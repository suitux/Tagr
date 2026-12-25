// @vitest-environment node
import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPlaybackSessionStats } from '@/features/player/playback-sessions'
import { GET } from './route'

const { findSongForStreaming, service } = vi.hoisted(() => ({
  findSongForStreaming: vi.fn(),
  service: {
    getTranscodingStatus: vi.fn(),
    findCachedTranscode: vi.fn(),
    ensureTranscoded: vi.fn(),
    markTranscodingUsed: vi.fn()
  }
}))

vi.mock('@/features/songs/songs.repository', () => ({ findSongForStreaming }))
vi.mock('@/features/transcoding/transcode.service', () => service)

describe('GET /api/songs/[id]/audio', () => {
  let dir: string
  let transcodePath: string
  let evictedPath: string

  const get = (playId: string) =>
    GET(new Request(`http://localhost/api/songs/1/audio?format=opus&play=${playId}`), {
      params: Promise.resolve({ id: '1' })
    })

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tagr-audio-route-'))
    transcodePath = path.join(dir, 'song.opus')
    evictedPath = path.join(dir, 'evicted.opus')
    fs.writeFileSync(path.join(dir, 'song.flac'), 'the original')
    fs.writeFileSync(transcodePath, 'opus')
  })

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  beforeEach(() => {
    findSongForStreaming.mockResolvedValue({
      filePath: path.join(dir, 'song.flac'),
      lossless: true,
      bitrate: 900_000,
      channels: 2
    })
    service.getTranscodingStatus.mockResolvedValue({ available: true, reason: null })
    service.findCachedTranscode.mockReset().mockResolvedValue(null)
    service.ensureTranscoded.mockReset().mockResolvedValue(null)
  })

  it('serves the cached transcode and counts its bytes', async () => {
    service.findCachedTranscode.mockResolvedValue(transcodePath)

    const response = await get('play-cached')

    expect(response.headers.get('X-Tagr-Audio-Format')).toBe('opus')
    expect(await response.text()).toBe('opus')
    expect(getPlaybackSessionStats('play-cached', 1)).toEqual({ format: 'opus', requests: 1, bytes: 4 })
  })

  it('serves the original when the transcode is evicted before it could be opened', async () => {
    service.findCachedTranscode.mockResolvedValueOnce(evictedPath)

    const response = await get('play-evicted')

    expect(response.status).toBe(200)
    expect(response.headers.get('X-Tagr-Audio-Format')).toBe('original')
    expect(await response.text()).toBe('the original')
    // The rest of the play stays on what it was really sent
    expect(getPlaybackSessionStats('play-evicted', 1)).toEqual({ format: 'original', requests: 1, bytes: 12 })
  })

  it('answers 404 when the song itself is not on disk', async () => {
    findSongForStreaming.mockResolvedValue({
      filePath: path.join(dir, 'gone.flac'),
      lossless: true,
      bitrate: 900_000,
      channels: 2
    })

    expect((await get('play-gone-file')).status).toBe(404)
  })
})

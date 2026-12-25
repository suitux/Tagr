// @vitest-environment node
import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { trackPlaybackRequest } from '@/features/player/playback-sessions'
import { resolveAudioDelivery, type StreamableSong } from './audio-delivery'

const service = vi.hoisted(() => ({
  getTranscodingStatus: vi.fn(),
  findCachedTranscode: vi.fn(),
  ensureTranscoded: vi.fn(),
  markTranscodingUsed: vi.fn()
}))

vi.mock('./transcode.service', () => service)

const CACHED = '/cache/abc.opus'

describe('resolveAudioDelivery', () => {
  let dir: string
  let song: StreamableSong
  let playCount = 0

  const nextPlayId = () => `play-test-${++playCount}`
  const opusRequest = (
    overrides: Partial<{ wait: boolean; playId: string | null; rangeStart: number | null }> = {}
  ) => ({
    wantsOpus: true,
    wait: false,
    playId: nextPlayId(),
    ...overrides
  })

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tagr-delivery-'))
    const filePath = path.join(dir, 'song.flac')
    fs.writeFileSync(filePath, 'flac')
    song = { id: 1, filePath, lossless: true, bitrate: 900_000, channels: 2 }
  })

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  beforeEach(() => {
    service.getTranscodingStatus.mockReset().mockResolvedValue({ available: true, reason: null })
    service.findCachedTranscode.mockReset().mockResolvedValue(null)
    service.ensureTranscoded.mockReset().mockResolvedValue(CACHED)
    service.markTranscodingUsed.mockReset()
  })

  it('serves the original when Opus was not asked for', async () => {
    const delivery = await resolveAudioDelivery(song, { wantsOpus: false, wait: false, playId: null })

    expect(delivery).toEqual({ filePath: song.filePath, format: 'original', outcome: null })
    expect(service.getTranscodingStatus).not.toHaveBeenCalled()
  })

  it('serves the cached transcode and records the use', async () => {
    service.findCachedTranscode.mockResolvedValue(CACHED)

    const delivery = await resolveAudioDelivery(song, opusRequest())

    expect(delivery).toMatchObject({ filePath: CACHED, format: 'opus', outcome: 'hit' })
    expect(delivery.contentType).toBe('audio/ogg; codecs=opus')
    expect(service.markTranscodingUsed).toHaveBeenCalledTimes(1)
  })

  it('serves the original and starts the transcode when it is not cached yet', async () => {
    const delivery = await resolveAudioDelivery(song, opusRequest())

    expect(delivery).toMatchObject({ filePath: song.filePath, format: 'original', outcome: 'miss' })
    expect(service.ensureTranscoded).toHaveBeenCalledTimes(1)
    expect(service.ensureTranscoded).toHaveBeenCalledWith(expect.anything(), song.channels, { background: true })
    expect(service.markTranscodingUsed).not.toHaveBeenCalled()
  })

  it('waits for the transcode when asked to', async () => {
    const delivery = await resolveAudioDelivery(song, opusRequest({ wait: true, playId: null }))

    expect(delivery).toMatchObject({ filePath: CACHED, format: 'opus', outcome: 'made' })
  })

  it('falls back to the original when the transcode fails', async () => {
    service.ensureTranscoded.mockResolvedValue(null)

    const delivery = await resolveAudioDelivery(song, opusRequest({ wait: true, playId: null }))

    expect(delivery).toMatchObject({ filePath: song.filePath, format: 'original', outcome: 'failed' })
  })

  it('does not transcode what is not worth it', async () => {
    const mp3 = { ...song, lossless: false, bitrate: 192_000 }

    const delivery = await resolveAudioDelivery(mp3, opusRequest())

    expect(delivery).toMatchObject({ format: 'original', outcome: 'skip' })
    expect(service.ensureTranscoded).not.toHaveBeenCalled()
  })

  it('serves the original when the server cannot transcode', async () => {
    service.getTranscodingStatus.mockResolvedValue({ available: false, reason: 'ffmpegMissing' })

    const delivery = await resolveAudioDelivery(song, opusRequest())

    expect(delivery).toMatchObject({ format: 'original', outcome: 'off' })
    expect(service.ensureTranscoded).not.toHaveBeenCalled()
  })

  it('keeps a play on the original once it started on it, even when the transcode is ready', async () => {
    const playId = nextPlayId()
    // The first range of this play went out as the original
    trackPlaybackRequest(playId, song.id, 'original')
    service.findCachedTranscode.mockResolvedValue(CACHED)

    const delivery = await resolveAudioDelivery(song, opusRequest({ playId }))

    expect(delivery).toMatchObject({ filePath: song.filePath, format: 'original', outcome: 'sticky' })
  })

  it('makes the transcode again for a play that started on it and lost the file', async () => {
    const playId = nextPlayId()
    trackPlaybackRequest(playId, song.id, 'opus')

    const delivery = await resolveAudioDelivery(song, opusRequest({ playId }))

    expect(delivery).toMatchObject({ filePath: CACHED, format: 'opus', outcome: 'made' })
  })

  describe('a play the server no longer remembers (restarted since it began)', () => {
    let transcodePath: string

    beforeAll(() => {
      transcodePath = path.join(dir, 'song.opus')
      fs.writeFileSync(transcodePath, Buffer.alloc(1000))
    })

    beforeEach(() => {
      service.findCachedTranscode.mockResolvedValue(transcodePath)
    })

    it('stays on the original when it asks for bytes the transcode does not have', async () => {
      const delivery = await resolveAudioDelivery(song, opusRequest({ rangeStart: 1000 }))

      expect(delivery).toMatchObject({ filePath: song.filePath, format: 'original', outcome: 'resumed' })
      expect(service.markTranscodingUsed).not.toHaveBeenCalled()
    })

    it('gets the transcode for a range the transcode has', async () => {
      const delivery = await resolveAudioDelivery(song, opusRequest({ rangeStart: 999 }))

      expect(delivery).toMatchObject({ filePath: transcodePath, format: 'opus', outcome: 'hit' })
    })

    it('does not second-guess a play it remembers starting on the transcode', async () => {
      const playId = nextPlayId()
      trackPlaybackRequest(playId, song.id, 'opus')

      // Past the end: the stream answers 416, which is the truth
      const delivery = await resolveAudioDelivery(song, opusRequest({ playId, rangeStart: 5000 }))

      expect(delivery).toMatchObject({ filePath: transcodePath, format: 'opus', outcome: 'hit' })
    })
  })

  it('leaves a file missing from disk to the stream, which answers 404', async () => {
    const gone = { ...song, filePath: path.join(dir, 'gone.flac') }

    const delivery = await resolveAudioDelivery(gone, opusRequest())

    expect(delivery).toEqual({ filePath: gone.filePath, format: 'original', outcome: null })
    expect(service.ensureTranscoded).not.toHaveBeenCalled()
  })
})

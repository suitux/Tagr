import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'

const mocks = vi.hoisted(() => ({ guard: vi.fn(), find: vi.fn(), stream: vi.fn() }))
vi.mock('@/lib/api/auth-guard', () => ({ requireRole: mocks.guard }))
vi.mock('@/features/songs/songs.repository', () => ({ findSongFilePath: mocks.find }))
vi.mock('@/features/songs/audio-stream', () => ({ streamAudioFile: mocks.stream }))

beforeEach(() => {
  vi.resetAllMocks()
  mocks.guard.mockResolvedValue({ authorized: true })
  mocks.find.mockResolvedValue({ filePath: '/music/café.mp3' })
  mocks.stream.mockReturnValue(new Response('audio', { status: 200 }))
})

describe('single download', () => {
  it('serves the file as an attachment with its UTF-8 name', async () => {
    const response = await GET(new Request('http://localhost'), { params: Promise.resolve({ id: '1' }) })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-disposition')).toContain("filename*=UTF-8''caf%C3%A9.mp3")
  })

  it('rejects invalid IDs and missing songs', async () => {
    expect((await GET(new Request('http://localhost'), { params: Promise.resolve({ id: '1x' }) })).status).toBe(400)
    mocks.find.mockResolvedValue(null)
    expect((await GET(new Request('http://localhost'), { params: Promise.resolve({ id: '1' }) })).status).toBe(404)
  })
})

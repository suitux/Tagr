import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Song } from '@/features/songs/domain'

const wantsOpus = vi.hoisted(() => ({ value: false }))

vi.mock('@/features/transcoding/streaming-quality', () => ({
  wantsOpusStream: () => wantsOpus.value
}))

const MB = 1024 * 1024

const song = (id: number, overrides: Partial<Song> = {}) =>
  ({ id, fileSize: 5 * MB, duration: 240, lossless: false, bitrate: 192_000, ...overrides }) as Song

function audioResponse(bytes: number, format: 'opus' | 'original' = 'original', status = 200) {
  return new Response(new Uint8Array(Math.min(bytes, 16)), {
    status,
    headers: { 'Content-Length': String(bytes), 'X-Tagr-Audio-Format': format }
  })
}

// The module keeps what is preloaded in module state
async function loadModule() {
  vi.resetModules()
  return import('./next-song-prefetch')
}

describe('next song prefetch', () => {
  const fetchMock = vi.fn()
  let objectUrls = 0

  beforeEach(() => {
    wantsOpus.value = false
    objectUrls = 0
    fetchMock.mockReset().mockImplementation(async () => audioResponse(5 * MB))
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:song-${++objectUrls}`)
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('downloads the song and hands it over once', async () => {
    const { prefetchSong, takePrefetched } = await loadModule()

    await prefetchSong(song(2))

    expect(fetchMock.mock.calls[0][0]).toBe('/api/songs/2/audio')
    expect(takePrefetched(2)).toMatchObject({ songId: 2, url: 'blob:song-1', format: 'original' })
    expect(takePrefetched(2)).toBeNull()
  })

  it('asks for the transcode, and waits for it, when this device streams Opus', async () => {
    wantsOpus.value = true
    fetchMock.mockImplementation(async () => audioResponse(4 * MB, 'opus'))
    const { prefetchSong, takePrefetched } = await loadModule()

    await prefetchSong(song(2, { fileSize: 40 * MB, lossless: true }))

    expect(fetchMock.mock.calls[0][0]).toBe('/api/songs/2/audio?format=opus&wait=1')
    expect(takePrefetched(2)?.format).toBe('opus')
  })

  it('does not download a file too big to hold in memory', async () => {
    const { prefetchSong, takePrefetched } = await loadModule()

    await prefetchSong(song(2, { fileSize: 40 * MB }))

    expect(fetchMock).not.toHaveBeenCalled()
    expect(takePrefetched(2)).toBeNull()
  })

  it('gives up when the server answers with something bigger than expected', async () => {
    wantsOpus.value = true
    // The transcode failed and the server fell back to the 40 MB original
    fetchMock.mockImplementation(async () => audioResponse(40 * MB, 'original'))
    const { prefetchSong, takePrefetched } = await loadModule()

    await prefetchSong(song(2, { fileSize: 40 * MB, lossless: true }))

    expect(takePrefetched(2)).toBeNull()
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it('still preloads behind a proxy that drops Content-Length, as long as it got what it asked for', async () => {
    wantsOpus.value = true
    const withoutLength = (format: string) =>
      ({
        ok: true,
        headers: new Headers({ 'X-Tagr-Audio-Format': format }),
        blob: async () => new Blob(['ogg'])
      }) as Response
    const { prefetchSong, takePrefetched } = await loadModule()

    fetchMock.mockImplementation(async () => withoutLength('original'))
    await prefetchSong(song(2, { fileSize: 40 * MB, lossless: true }))
    expect(takePrefetched(2)).toBeNull()

    fetchMock.mockImplementation(async () => withoutLength('opus'))
    await prefetchSong(song(3, { fileSize: 40 * MB, lossless: true }))
    expect(takePrefetched(3)?.format).toBe('opus')
  })

  it('gives up on an error response', async () => {
    fetchMock.mockImplementation(async () => audioResponse(100, 'original', 404))
    const { prefetchSong, takePrefetched } = await loadModule()

    await prefetchSong(song(2))

    expect(takePrefetched(2)).toBeNull()
  })

  it('does not ask again for a song the server would not hand over', async () => {
    fetchMock.mockImplementation(async () => audioResponse(100, 'original', 500))
    const { prefetchSong } = await loadModule()

    await prefetchSong(song(2))
    await prefetchSong(song(2))
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // The transcode failed and the original came back instead: every retry would start that download again
    wantsOpus.value = true
    fetchMock.mockImplementation(async () => audioResponse(40 * MB, 'original'))
    await prefetchSong(song(3, { fileSize: 40 * MB, lossless: true }))
    await prefetchSong(song(3, { fileSize: 40 * MB, lossless: true }))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('tries a song given up on again once it becomes next anew', async () => {
    fetchMock.mockImplementation(async () => audioResponse(100, 'original', 500))
    const { prefetchSong, cancelPrefetch, takePrefetched } = await loadModule()
    await prefetchSong(song(2))

    // Still next: nothing changes
    cancelPrefetch(2)
    await prefetchSong(song(2))
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // Something else was next (or started playing) in between
    cancelPrefetch(3)
    fetchMock.mockImplementation(async () => audioResponse(5 * MB))
    await prefetchSong(song(2))

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(takePrefetched(2)).not.toBeNull()
  })

  it('waits before retrying a download the network dropped', async () => {
    vi.useFakeTimers()
    try {
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
      const { prefetchSong, takePrefetched } = await loadModule()

      await prefetchSong(song(2))
      await prefetchSong(song(2))
      expect(fetchMock).toHaveBeenCalledTimes(1)

      vi.advanceTimersByTime(30_000)
      fetchMock.mockImplementation(async () => audioResponse(5 * MB))
      await prefetchSong(song(2))

      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(takePrefetched(2)).not.toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('does nothing when the same song is asked for again', async () => {
    const { prefetchSong } = await loadModule()

    await prefetchSong(song(2))
    await prefetchSong(song(2))

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('frees what was preloaded when another song becomes next', async () => {
    const { prefetchSong, cancelPrefetch, takePrefetched } = await loadModule()
    await prefetchSong(song(2))

    cancelPrefetch(2)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()

    cancelPrefetch(3)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:song-1')
    expect(takePrefetched(2)).toBeNull()
  })

  it('aborts a download in progress when it is cancelled', async () => {
    let signal: AbortSignal | undefined
    fetchMock.mockImplementation((_url: string, init: RequestInit) => {
      signal = init.signal ?? undefined
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      })
    })
    const { prefetchSong, cancelPrefetch, takePrefetched } = await loadModule()

    const pending = prefetchSong(song(2))
    cancelPrefetch()
    await pending

    expect(signal?.aborted).toBe(true)
    expect(takePrefetched(2)).toBeNull()
  })

  describe('hasComfortableBuffer', () => {
    const audio = (state: { src?: string; currentTime: number; duration: number; ranges: [number, number][] }) =>
      ({
        src: state.src ?? 'http://localhost/api/songs/1/audio',
        currentTime: state.currentTime,
        duration: state.duration,
        buffered: {
          length: state.ranges.length,
          start: (index: number) => state.ranges[index][0],
          end: (index: number) => state.ranges[index][1]
        }
      }) as unknown as HTMLAudioElement

    it('waits while the playing song has little ahead of the playhead', async () => {
      const { hasComfortableBuffer } = await loadModule()
      expect(hasComfortableBuffer(audio({ currentTime: 12, duration: 240, ranges: [[0, 20]] }))).toBe(false)
      expect(hasComfortableBuffer(audio({ currentTime: 12, duration: 240, ranges: [] }))).toBe(false)
    })

    it('goes ahead with 30 s buffered or the whole song loaded', async () => {
      const { hasComfortableBuffer } = await loadModule()
      expect(hasComfortableBuffer(audio({ currentTime: 12, duration: 240, ranges: [[0, 60]] }))).toBe(true)
      expect(hasComfortableBuffer(audio({ currentTime: 12, duration: 25, ranges: [[0, 25]] }))).toBe(true)
    })

    it('goes ahead when the song plays from memory', async () => {
      const { hasComfortableBuffer } = await loadModule()
      expect(hasComfortableBuffer(audio({ src: 'blob:song-1', currentTime: 0, duration: 240, ranges: [] }))).toBe(true)
    })
  })
})

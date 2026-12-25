import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Song } from '@/features/songs/domain'
import type { PrefetchedSong } from './next-song-prefetch'

const state = vi.hoisted(() => ({
  wantsOpus: false,
  prefetched: null as PrefetchedSong | null,
  cancelPrefetch: vi.fn()
}))

vi.mock('@/features/transcoding/streaming-quality', () => ({
  wantsOpusStream: () => state.wantsOpus
}))

vi.mock('./next-song-prefetch', () => ({
  takePrefetched: (songId: number) => (state.prefetched?.songId === songId ? state.prefetched : null),
  cancelPrefetch: state.cancelPrefetch
}))

const song = (id: number) => ({ id, title: `Song ${id}`, fileName: `${id}.flac` }) as Song
const path = (audio: HTMLAudioElement) => audio.src.replace(/^https?:\/\/[^/]+/, '')

async function loadModule() {
  vi.resetModules()
  const diagnostics = await import('./playback-diagnostics')
  const source = await import('./playback-source')
  return { ...diagnostics, ...source }
}

describe('loadPlaybackSource', () => {
  beforeEach(() => {
    localStorage.clear()
    state.wantsOpus = false
    state.prefetched = null
    state.cancelPrefetch.mockReset()
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('streams the file from a URL that is the same on every play', async () => {
    const { loadPlaybackSource } = await loadModule()
    const audio = new Audio()

    loadPlaybackSource(audio, song(1))

    expect(path(audio)).toBe('/api/songs/1/audio')
  })

  it('asks for Opus with a play id of its own', async () => {
    state.wantsOpus = true
    const { loadPlaybackSource } = await loadModule()
    const audio = new Audio()

    loadPlaybackSource(audio, song(1))
    const first = path(audio)
    loadPlaybackSource(audio, song(1))

    expect(first).toMatch(/^\/api\/songs\/1\/audio\?format=opus&play=[\w-]{8,}$/)
    expect(path(audio)).not.toBe(first)
  })

  it('plays the preloaded copy and drops any other preload', async () => {
    state.prefetched = { songId: 2, url: 'blob:preloaded-2', bytes: 4096, format: 'opus' }
    const { loadPlaybackSource } = await loadModule()
    const audio = new Audio()

    loadPlaybackSource(audio, song(2))

    expect(audio.src).toBe('blob:preloaded-2')
    expect(state.cancelPrefetch).toHaveBeenCalled()
  })

  it('frees the preloaded copy once the element has moved on from it', async () => {
    state.prefetched = { songId: 2, url: 'blob:preloaded-2', bytes: 4096, format: 'opus' }
    const { loadPlaybackSource } = await loadModule()
    const audio = new Audio()

    loadPlaybackSource(audio, song(2))
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()

    state.prefetched = null
    loadPlaybackSource(audio, song(3))
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preloaded-2')
  })

  it('falls back to the network when the preloaded copy does not play', async () => {
    state.prefetched = { songId: 2, url: 'blob:preloaded-2', bytes: 4096, format: 'opus' }
    const { loadPlaybackSource } = await loadModule()
    const audio = new Audio()

    loadPlaybackSource(audio, song(2))
    audio.dispatchEvent(new Event('error'))

    expect(path(audio)).toBe('/api/songs/2/audio')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preloaded-2')
    expect(audio.play).toHaveBeenCalled()
  })

  it('does not retry a later song because an earlier preload was loaded', async () => {
    state.prefetched = { songId: 2, url: 'blob:preloaded-2', bytes: 4096, format: 'opus' }
    const { loadPlaybackSource } = await loadModule()
    const audio = new Audio()

    loadPlaybackSource(audio, song(2))
    state.prefetched = null
    loadPlaybackSource(audio, song(3))
    audio.dispatchEvent(new Event('error'))

    expect(path(audio)).toBe('/api/songs/3/audio')
    expect(audio.play).not.toHaveBeenCalled()
  })

  it('records where each play came from while the diagnostics are on', async () => {
    const { loadPlaybackSource, usePlaybackDiagnosticsStore } = await loadModule()
    usePlaybackDiagnosticsStore.getState().setEnabled(true)
    const audio = new Audio()

    loadPlaybackSource(audio, song(1))
    state.prefetched = { songId: 2, url: 'blob:preloaded-2', bytes: 4096, format: 'opus' }
    loadPlaybackSource(audio, song(2))

    const [latest, earlier] = usePlaybackDiagnosticsStore.getState().samples
    expect(earlier).toMatchObject({ songId: 1, source: 'network', requested: 'original', prefetchedBytes: null })
    expect(audio.src).toBe('blob:preloaded-2')
    expect(latest).toMatchObject({ songId: 2, source: 'prefetch', requested: 'opus', prefetchedBytes: 4096 })
  })
})

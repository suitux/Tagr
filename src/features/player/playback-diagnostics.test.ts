import { beforeEach, describe, expect, it, vi } from 'vitest'

// The stored setting is read once when the store module is created
async function loadStore() {
  vi.resetModules()
  return import('./playback-diagnostics')
}

const play = {
  playId: 'play-1234',
  songId: 1,
  title: 'Song',
  source: 'network' as const,
  requested: 'original' as const,
  prefetchedBytes: null
}

describe('playback diagnostics', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('is off by default and records nothing', async () => {
    const { usePlaybackDiagnosticsStore, isPlaybackDiagnosticsEnabled } = await loadStore()

    usePlaybackDiagnosticsStore.getState().beginPlay(play)

    expect(isPlaybackDiagnosticsEnabled()).toBe(false)
    expect(usePlaybackDiagnosticsStore.getState().samples).toEqual([])
  })

  it('remembers being turned on', async () => {
    const first = await loadStore()
    first.usePlaybackDiagnosticsStore.getState().setEnabled(true)

    const second = await loadStore()
    expect(second.isPlaybackDiagnosticsEnabled()).toBe(true)
  })

  it('times a play from the request to the first playing event', async () => {
    const { usePlaybackDiagnosticsStore, PLAYBACK_DIAGNOSTICS_STORAGE_KEY } = await loadStore()
    localStorage.setItem(PLAYBACK_DIAGNOSTICS_STORAGE_KEY, '1')
    usePlaybackDiagnosticsStore.getState().setEnabled(true)

    const now = vi.spyOn(performance, 'now')
    now.mockReturnValue(1000)
    usePlaybackDiagnosticsStore.getState().beginPlay(play)
    now.mockReturnValue(1420)
    usePlaybackDiagnosticsStore.getState().markPlaying()
    // Resuming after a pause fires `playing` again; the start was already measured
    now.mockReturnValue(9000)
    usePlaybackDiagnosticsStore.getState().markPlaying()

    expect(usePlaybackDiagnosticsStore.getState().samples[0].startMs).toBe(420)
    now.mockRestore()
  })

  it('counts waits only once the song has started', async () => {
    const { usePlaybackDiagnosticsStore } = await loadStore()
    const store = usePlaybackDiagnosticsStore.getState()
    store.setEnabled(true)

    store.beginPlay(play)
    store.markWaiting()
    store.markPlaying()
    store.markWaiting()
    store.markWaiting()

    expect(usePlaybackDiagnosticsStore.getState().samples[0].stalls).toBe(2)
  })

  it('attaches the server numbers to their play', async () => {
    const { usePlaybackDiagnosticsStore } = await loadStore()
    const store = usePlaybackDiagnosticsStore.getState()
    store.setEnabled(true)
    store.beginPlay(play)
    store.beginPlay({ ...play, playId: 'play-5678' })

    store.setServerStats('play-1234', { format: 'original', requests: 3, bytes: 4096 })

    const [latest, earlier] = usePlaybackDiagnosticsStore.getState().samples
    expect(latest.server).toBeNull()
    expect(earlier.server).toEqual({ format: 'original', requests: 3, bytes: 4096 })
  })
})

import { create } from 'zustand'
import type { AudioFormat, PlaybackSessionStats } from './domain'
import { describeNetwork } from './network-info'

export const PLAYBACK_DIAGNOSTICS_STORAGE_KEY = 'tagr-playback-diagnostics'

const MAX_SAMPLES = 20

export interface PlaybackSample {
  /** Sent to the audio endpoint as `?play=`, which is how the server counts this play's requests. */
  playId: string
  songId: number
  title: string
  /** `prefetch`: the song was already in memory when it started, nothing was asked of the network. */
  source: 'network' | 'prefetch'
  requested: AudioFormat
  /** From asking the audio element to play to the first `playing` event; null until it happens. */
  startMs: number | null
  /** `waiting` events after playback began: rebuffering, plus any seek outside what was buffered. */
  stalls: number
  network: string | null
  /** Size of the prefetched file; a play from the network gets its bytes from `server` instead. */
  prefetchedBytes: number | null
  server: PlaybackSessionStats | null
}

interface PlaybackDiagnosticsState {
  enabled: boolean
  samples: PlaybackSample[]
  setEnabled: (enabled: boolean) => void
  beginPlay: (
    play: Pick<PlaybackSample, 'playId' | 'songId' | 'title' | 'source' | 'requested' | 'prefetchedBytes'>
  ) => void
  markPlaying: () => void
  markWaiting: () => void
  setServerStats: (playId: string, stats: PlaybackSessionStats) => void
  clear: () => void
}

function loadEnabled(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(PLAYBACK_DIAGNOSTICS_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function saveEnabled(enabled: boolean) {
  try {
    if (enabled) window.localStorage.setItem(PLAYBACK_DIAGNOSTICS_STORAGE_KEY, '1')
    else window.localStorage.removeItem(PLAYBACK_DIAGNOSTICS_STORAGE_KEY)
  } catch {
    // Storage may be unavailable (private mode); the panel still works for this session.
  }
}

/** When the play in progress was asked for, on the `performance.now()` clock. */
let playRequestedAt: number | null = null

function updateLatest(samples: PlaybackSample[], patch: (sample: PlaybackSample) => PlaybackSample): PlaybackSample[] {
  return samples.length === 0 ? samples : [patch(samples[0]), ...samples.slice(1)]
}

/**
 * Measures what a listener waits for: how long a song takes to start, and how much was downloaded
 * to play it. Off unless turned on per device; while off nothing is recorded and no play id is sent.
 */
export const usePlaybackDiagnosticsStore = create<PlaybackDiagnosticsState>((set, get) => ({
  enabled: loadEnabled(),
  samples: [],

  setEnabled: enabled => {
    saveEnabled(enabled)
    set({ enabled })
  },

  beginPlay: play => {
    if (!get().enabled) return
    playRequestedAt = performance.now()
    const sample: PlaybackSample = { ...play, startMs: null, stalls: 0, network: describeNetwork(), server: null }
    set(state => ({ samples: [sample, ...state.samples].slice(0, MAX_SAMPLES) }))
  },

  markPlaying: () => {
    if (playRequestedAt === null) return
    const startMs = Math.round(performance.now() - playRequestedAt)
    playRequestedAt = null
    set(state => ({ samples: updateLatest(state.samples, sample => ({ ...sample, startMs })) }))
  },

  markWaiting: () => {
    // Before the first `playing` the wait is the start itself, already measured as `startMs`
    if (!get().enabled || playRequestedAt !== null) return
    set(state => ({ samples: updateLatest(state.samples, sample => ({ ...sample, stalls: sample.stalls + 1 })) }))
  },

  setServerStats: (playId, stats) =>
    set(state => ({
      samples: state.samples.map(sample => (sample.playId === playId ? { ...sample, server: stats } : sample))
    })),

  clear: () => set({ samples: [] })
}))

export function isPlaybackDiagnosticsEnabled(): boolean {
  return usePlaybackDiagnosticsStore.getState().enabled
}

/** `crypto.randomUUID()` needs a secure context, and a self-hosted Tagr is often plain http on a LAN. */
export function createPlayId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
}

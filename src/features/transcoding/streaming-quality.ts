import { create } from 'zustand'
import { isMeteredConnection } from '@/features/player/network-info'
import { isStreamingQuality, shouldTranscode, TRANSCODE_MEDIA_TYPE, type StreamingQuality } from './domain'

export const STREAMING_QUALITY_STORAGE_KEY = 'tagr-streaming-quality'

function loadQuality(): StreamingQuality {
  if (typeof window === 'undefined') return 'original'
  try {
    const stored = window.localStorage.getItem(STREAMING_QUALITY_STORAGE_KEY)
    return isStreamingQuality(stored) ? stored : 'original'
  } catch {
    return 'original'
  }
}

function saveQuality(quality: StreamingQuality) {
  try {
    window.localStorage.setItem(STREAMING_QUALITY_STORAGE_KEY, quality)
  } catch {
    // Storage may be unavailable (private mode, blocked site data); the choice still applies for this session.
  }
}

interface StreamingQualityState {
  quality: StreamingQuality
  /**
   * Whether the server can transcode, as it last said (`useTranscodingAvailabilitySync`). Null until
   * it has answered: it is then taken to be able to, since asking a server that cannot only costs a
   * URL the browser does not cache.
   */
  serverAvailable: boolean | null
  setQuality: (quality: StreamingQuality) => void
  setServerAvailable: (available: boolean) => void
}

/**
 * What this device asks the server for. Kept in the browser on purpose: the same account wants the
 * original at a desk and something lighter on a phone.
 */
export const useStreamingQualityStore = create<StreamingQualityState>(set => ({
  quality: loadQuality(),
  serverAvailable: null,
  setQuality: quality => {
    saveQuality(quality)
    set({ quality })
  },
  setServerAvailable: serverAvailable => set({ serverAvailable })
}))

let opusSupport: boolean | undefined

/** Whether this browser plays Ogg Opus. When it does not, the original is asked for whatever the setting. */
export function canPlayOpus(): boolean {
  if (typeof document === 'undefined') return false
  opusSupport ??= document.createElement('audio').canPlayType(TRANSCODE_MEDIA_TYPE) !== ''
  return opusSupport
}

/**
 * Whether the setting, right now on this network, means asking for transcodes at all. Not on a
 * server that has said it cannot make them: the stored choice outlives `TRANSCODE_CACHE_MAX_MB=0`,
 * and Settings shows "Original" there.
 */
export function isTranscodedStreamingActive(
  quality: StreamingQuality = useStreamingQualityStore.getState().quality
): boolean {
  if (quality === 'original' || !canPlayOpus()) return false
  if (useStreamingQualityStore.getState().serverAvailable === false) return false
  return quality === 'always' || isMeteredConnection()
}

/**
 * Whether to ask for `song` as Opus. Decided once per play, when the audio element gets its URL: a
 * network change mid-song only applies from the next one.
 */
export function wantsOpusStream(song: { lossless: boolean; bitrate: number | null }): boolean {
  return isTranscodedStreamingActive() && shouldTranscode(song)
}

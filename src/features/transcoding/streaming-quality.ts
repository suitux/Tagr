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
  setQuality: (quality: StreamingQuality) => void
}

/**
 * What this device asks the server for. Kept in the browser on purpose: the same account wants the
 * original at a desk and something lighter on a phone.
 */
export const useStreamingQualityStore = create<StreamingQualityState>(set => ({
  quality: loadQuality(),
  setQuality: quality => {
    saveQuality(quality)
    set({ quality })
  }
}))

let opusSupport: boolean | undefined

/** Whether this browser plays Ogg Opus. When it does not, the original is asked for whatever the setting. */
export function canPlayOpus(): boolean {
  if (typeof document === 'undefined') return false
  opusSupport ??= document.createElement('audio').canPlayType(TRANSCODE_MEDIA_TYPE) !== ''
  return opusSupport
}

/** Whether the setting, right now on this network, means asking for transcodes at all. */
export function isTranscodedStreamingActive(
  quality: StreamingQuality = useStreamingQualityStore.getState().quality
): boolean {
  if (quality === 'original' || !canPlayOpus()) return false
  return quality === 'always' || isMeteredConnection()
}

/**
 * Whether to ask for `song` as Opus. Decided once per play, when the audio element gets its URL: a
 * network change mid-song only applies from the next one.
 */
export function wantsOpusStream(song: { lossless: boolean; bitrate: number | null }): boolean {
  return isTranscodedStreamingActive() && shouldTranscode(song)
}

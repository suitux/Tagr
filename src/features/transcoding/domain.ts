/** The one profile songs are transcoded to. One profile means one cache and nothing to choose from. */
export const TRANSCODE_BITRATE_KBPS = 128
export const TRANSCODE_CONTENT_TYPE = 'audio/ogg; codecs=opus'
/** What the browser is asked before Opus is ever requested; see `canPlayOpus`. */
export const TRANSCODE_MEDIA_TYPE = 'audio/ogg; codecs="opus"'

/** A lossy file at or under this bitrate (bits per second) is sent as it is. */
export const TRANSCODE_MIN_LOSSY_BITRATE = 256_000

export const DEFAULT_TRANSCODE_CACHE_MAX_MB = 2048

/** `AppProperty` with the cache limit an admin chose, in GB. Without it the env var or the default applies. */
export const TRANSCODE_CACHE_MAX_GB_KEY = 'transcodeCacheMaxGb'
export const BYTES_PER_GB = 1024 * 1024 * 1024
/** Turning transcoding off is the env var's job (`0`), so the setting has a floor. */
export const TRANSCODE_CACHE_MIN_GB = 0.5
export const TRANSCODE_CACHE_MAX_GB = 10_000

export function isTranscodeCacheGb(value: unknown): value is number {
  return typeof value === 'number' && value >= TRANSCODE_CACHE_MIN_GB && value <= TRANSCODE_CACHE_MAX_GB
}

/**
 * Per-device choice of what the player asks the server for:
 * - `original`: the file as it is (the default: nothing is transcoded until someone asks for it)
 * - `auto`: Opus on mobile data, the original otherwise
 * - `always`: Opus on any network
 */
export const STREAMING_QUALITIES = ['original', 'auto', 'always'] as const
export type StreamingQuality = (typeof STREAMING_QUALITIES)[number]

export function isStreamingQuality(value: unknown): value is StreamingQuality {
  return STREAMING_QUALITIES.includes(value as StreamingQuality)
}

/**
 * Only what gets noticeably smaller is transcoded: lossless files and high-bitrate lossy ones.
 * Re-encoding an ordinary MP3 would cost quality and save next to nothing.
 */
export function shouldTranscode(song: { lossless: boolean; bitrate: number | null }): boolean {
  if (song.lossless) return true
  return (song.bitrate ?? 0) > TRANSCODE_MIN_LOSSY_BITRATE
}

/** Rough size of a song's transcode (Opus is VBR, plus Ogg framing); null without a duration. */
export function estimateTranscodedBytes(durationSeconds: number | null): number | null {
  if (!durationSeconds || durationSeconds <= 0) return null
  return Math.ceil(((durationSeconds * TRANSCODE_BITRATE_KBPS * 1000) / 8) * 1.1)
}

/** `disabled`: `TRANSCODE_CACHE_MAX_MB=0`. `ffmpegMissing`: no ffmpeg with libopus on the server. */
export type TranscodingUnavailableReason = 'disabled' | 'ffmpegMissing'

export interface TranscodingStatus {
  available: boolean
  reason: TranscodingUnavailableReason | null
}

export interface TranscodeCacheSummary {
  files: number
  bytes: number
  maxBytes: number
}

/** `cache` is only there for an admin. */
export interface TranscodingInfo {
  status: TranscodingStatus
  cache?: TranscodeCacheSummary
}

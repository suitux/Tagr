/** What the audio endpoint sent: the file as it is on disk, or its Opus transcode. */
export type AudioFormat = 'original' | 'opus'

/** Server side of one play, for the playback diagnostics panel. */
export interface PlaybackSessionStats {
  format: AudioFormat
  /** Requests the browser made for this play; a song is fetched in several ranges. */
  requests: number
  /** Bytes actually sent, which is less than the file when the browser stopped early. */
  bytes: number
}

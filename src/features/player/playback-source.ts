import type { Song } from '@/features/songs/domain'
import { getSongAudioUrl } from '@/features/songs/song-file-helpers'
import { wantsOpusStream } from '@/features/transcoding/streaming-quality'
import { createPlayId, isPlaybackDiagnosticsEnabled, usePlaybackDiagnosticsStore } from './playback-diagnostics'

/**
 * The URL the audio element should load to play `song`. Everything that decides where a song's bytes
 * come from goes through here, so the player store only ever assigns a `src`.
 */
export function resolvePlaybackSource(song: Song): string {
  const wantsOpus = wantsOpusStream(song)
  const diagnostics = isPlaybackDiagnosticsEnabled()

  // A request for Opus may be answered with the original while the transcode is still being made, so
  // the play id is what keeps every range of this play on the same file. Otherwise it is only there
  // to count requests, and without the panel the URL stays the same on every play, which lets the
  // browser reuse what it already downloaded.
  const playId = wantsOpus || diagnostics ? createPlayId() : null

  if (playId && diagnostics) {
    usePlaybackDiagnosticsStore.getState().beginPlay({
      playId,
      songId: song.id,
      title: song.title ?? song.fileName,
      source: 'network',
      requested: wantsOpus ? 'opus' : 'original',
      prefetchedBytes: null
    })
  }

  return getSongAudioUrl(song.id, { playId, format: wantsOpus ? 'opus' : null })
}

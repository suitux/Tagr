import type { Song } from '@/features/songs/domain'
import { getSongAudioUrl } from '@/features/songs/song-file-helpers'
import { createPlayId, isPlaybackDiagnosticsEnabled, usePlaybackDiagnosticsStore } from './playback-diagnostics'

/**
 * The URL the audio element should load to play `song`. Everything that decides where a song's bytes
 * come from goes through here, so the player store only ever assigns a `src`.
 */
export function resolvePlaybackSource(song: Song): string {
  // The play id is only there to count requests; without the panel the URL stays the same on every
  // play, so the browser can reuse what it already downloaded.
  const playId = isPlaybackDiagnosticsEnabled() ? createPlayId() : null

  if (playId) {
    usePlaybackDiagnosticsStore.getState().beginPlay({
      playId,
      songId: song.id,
      title: song.title ?? song.fileName,
      source: 'network',
      requested: 'original',
      prefetchedBytes: null
    })
  }

  return getSongAudioUrl(song.id, { playId })
}

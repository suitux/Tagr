import type { Song } from '@/features/songs/domain'
import { getSongAudioUrl } from '@/features/songs/song-file-helpers'
import { wantsOpusStream } from '@/features/transcoding/streaming-quality'
import type { AudioFormat } from './domain'
import { cancelPrefetch, takePrefetched } from './next-song-prefetch'
import { createPlayId, isPlaybackDiagnosticsEnabled, usePlaybackDiagnosticsStore } from './playback-diagnostics'

/** Object URL the audio element is playing from, when the song was preloaded. */
let playingObjectUrl: string | null = null
/** Falls back to the network if a preloaded song turns out not to play; removed on the next load. */
let preloadedErrorHandler: { audio: HTMLAudioElement; listener: () => void } | null = null

function recordPlay(
  song: Song,
  play: { playId: string; source: 'network' | 'prefetch'; requested: AudioFormat; bytes: number | null }
) {
  usePlaybackDiagnosticsStore.getState().beginPlay({
    playId: play.playId,
    songId: song.id,
    title: song.title ?? song.fileName,
    source: play.source,
    requested: play.requested,
    prefetchedBytes: play.bytes
  })
}

function networkUrl(song: Song): string {
  const wantsOpus = wantsOpusStream(song)
  const diagnostics = isPlaybackDiagnosticsEnabled()

  // A request for Opus may be answered with the original while the transcode is still being made, so
  // the play id is what keeps every range of this play on the same file. Otherwise it is only there
  // to count requests, and without the panel the URL stays the same on every play, which lets the
  // browser reuse what it already downloaded.
  const playId = wantsOpus || diagnostics ? createPlayId() : null

  if (playId && diagnostics) {
    recordPlay(song, { playId, source: 'network', requested: wantsOpus ? 'opus' : 'original', bytes: null })
  }

  return getSongAudioUrl(song.id, { playId, format: wantsOpus ? 'opus' : null })
}

function clearPreloadedErrorHandler() {
  if (!preloadedErrorHandler) return
  preloadedErrorHandler.audio.removeEventListener('error', preloadedErrorHandler.listener)
  preloadedErrorHandler = null
}

/** Frees the preloaded song the element was playing from, once the element no longer points at it. */
export function releasePlaybackSource(): void {
  clearPreloadedErrorHandler()
  if (playingObjectUrl) URL.revokeObjectURL(playingObjectUrl)
  playingObjectUrl = null
}

/**
 * Points the audio element at `song`. Everything that decides where a song's bytes come from goes
 * through here: the copy preloaded while the previous song played if there is one, otherwise the
 * network, as Opus or as the file itself depending on this device's streaming setting.
 */
export function loadPlaybackSource(audio: HTMLAudioElement, song: Song): void {
  const previousObjectUrl = playingObjectUrl
  clearPreloadedErrorHandler()

  const prefetched = takePrefetched(song.id)
  // Whatever else was being preloaded was for a song that is not next any more
  cancelPrefetch()

  if (prefetched) {
    playingObjectUrl = prefetched.url
    audio.src = prefetched.url

    if (isPlaybackDiagnosticsEnabled()) {
      recordPlay(song, {
        playId: createPlayId(),
        source: 'prefetch',
        requested: prefetched.format,
        bytes: prefetched.bytes
      })
    }

    const listener = () => {
      preloadedErrorHandler = null
      releasePlaybackSource()
      audio.src = networkUrl(song)
      void audio.play().catch(() => undefined)
    }
    preloadedErrorHandler = { audio, listener }
    audio.addEventListener('error', listener, { once: true })
  } else {
    playingObjectUrl = null
    audio.src = networkUrl(song)
  }

  // Only now that the element has let go of it
  if (previousObjectUrl) URL.revokeObjectURL(previousObjectUrl)
}

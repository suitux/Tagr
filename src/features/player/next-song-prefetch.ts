import type { Song } from '@/features/songs/domain'
import { getSongAudioUrl } from '@/features/songs/song-file-helpers'
import { estimateTranscodedBytes } from '@/features/transcoding/domain'
import { wantsOpusStream } from '@/features/transcoding/streaming-quality'
import type { AudioFormat } from './domain'

/** The next song is held in memory, so only what is small enough to sit there is preloaded. */
export const PREFETCH_MAX_BYTES = 25 * 1024 * 1024
/** Skipping through songs should not download (or make the server transcode) each one's successor. */
export const PREFETCH_AFTER_SECONDS = 10
/** The preload must not starve the song that is playing: it waits until that one has this much ahead. */
const COMFORTABLE_BUFFER_SECONDS = 30
/** A connection that dropped may be back in a moment; an answer from the server is not going to change. */
const NETWORK_RETRY_MS = 30_000

export interface PrefetchedSong {
  songId: number
  /** Object URL of the whole file; whoever takes it revokes it. */
  url: string
  bytes: number
  format: AudioFormat
}

let inFlight: { songId: number; controller: AbortController } | null = null
let ready: PrefetchedSong | null = null
/**
 * The song whose preload did not work out, and until when it is left alone. The caller asks again
 * every second for as long as the song stays next: without this each of those would be a request.
 */
let givenUp: { songId: number; until: number } | null = null

/** What preloading `song` would download, or null when that cannot be told beforehand. */
export function expectedPrefetchBytes(song: Song, wantsOpus: boolean): number | null {
  return wantsOpus ? estimateTranscodedBytes(song.duration) : song.fileSize
}

/** True once the playing song is far enough ahead of the playhead (or fully loaded) to share the connection. */
export function hasComfortableBuffer(audio: HTMLAudioElement): boolean {
  // Played from memory: nothing left to download
  if (audio.src.startsWith('blob:')) return true

  const { buffered, currentTime, duration } = audio
  for (let index = 0; index < buffered.length; index++) {
    if (buffered.start(index) > currentTime || buffered.end(index) < currentTime) continue

    const end = buffered.end(index)
    return end - currentTime >= COMFORTABLE_BUFFER_SECONDS || (Number.isFinite(duration) && end >= duration - 1)
  }

  return false
}

/**
 * Downloads `song` whole, so that playing it next starts from memory instead of from the network.
 * Asking twice for the same song does nothing; asking for another one drops what was there.
 * A song the server would not hand over (error, or bigger than what fits here) is not asked for
 * again while it stays next; one lost to the network is, after a while.
 *
 * With transcoding on, the request waits for a transcode that is not made yet (`wait`): nobody is
 * listening to this song, and it is how the server gets it ready in time.
 */
export async function prefetchSong(song: Song): Promise<void> {
  if (ready?.songId === song.id || inFlight?.songId === song.id) return
  if (givenUp?.songId === song.id && Date.now() < givenUp.until) return
  cancelPrefetch()

  const wantsOpus = wantsOpusStream(song)
  const expected = expectedPrefetchBytes(song, wantsOpus)
  if (expected !== null && expected > PREFETCH_MAX_BYTES) return

  const controller = new AbortController()
  inFlight = { songId: song.id, controller }

  try {
    const response = await fetch(getSongAudioUrl(song.id, { format: wantsOpus ? 'opus' : null, wait: wantsOpus }), {
      signal: controller.signal,
      credentials: 'same-origin',
      // The song that is playing may still be buffering on the same connection
      priority: 'low'
    })

    const format: AudioFormat = response.headers.get('X-Tagr-Audio-Format') === 'opus' ? 'opus' : 'original'
    const announced = Number(response.headers.get('Content-Length'))
    // The server may have sent the original after all (transcode failed), which can be far bigger than
    // what was asked for. Some reverse proxies drop Content-Length: then the format has to be the one
    // whose size was estimated above.
    const tooBig = announced > 0 ? announced > PREFETCH_MAX_BYTES : format !== (wantsOpus ? 'opus' : 'original')

    if (!response.ok || tooBig) {
      givenUp = { songId: song.id, until: Infinity }
      controller.abort()
      return
    }

    const blob = await response.blob()
    // Replaced or cancelled while the body was coming in
    if (inFlight?.controller !== controller) return

    ready = {
      songId: song.id,
      url: URL.createObjectURL(blob),
      bytes: blob.size,
      format
    }
  } catch {
    // Offline or cut off half way: it will simply be streamed when its turn comes, unless the network
    // is back before that. Aborted means cancelled from outside, which is not a failure.
    if (!controller.signal.aborted) givenUp = { songId: song.id, until: Date.now() + NETWORK_RETRY_MS }
  } finally {
    if (inFlight?.controller === controller) inFlight = null
  }
}

/** Stops the download in progress and frees what was preloaded, unless it is for `keepSongId`. */
export function cancelPrefetch(keepSongId?: number): void {
  if (givenUp && givenUp.songId !== keepSongId) givenUp = null

  if (inFlight && inFlight.songId !== keepSongId) {
    inFlight.controller.abort()
    inFlight = null
  }

  if (ready && ready.songId !== keepSongId) {
    URL.revokeObjectURL(ready.url)
    ready = null
  }
}

/** Hands over the preloaded `songId`, if that is what was preloaded. The caller now owns its URL. */
export function takePrefetched(songId: number): PrefetchedSong | null {
  if (ready?.songId !== songId) return null

  const prefetched = ready
  ready = null
  return prefetched
}

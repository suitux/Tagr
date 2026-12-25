import fs from 'fs'
import type { AudioFormat } from '@/features/player/domain'
import { getPlaybackSessionFormat } from '@/features/player/playback-sessions'
import { shouldTranscode, TRANSCODE_CONTENT_TYPE } from './domain'
import { ensureTranscoded, findCachedTranscode, getTranscodingStatus, markTranscodingUsed } from './transcode.service'

export interface StreamableSong {
  id: number
  filePath: string
  lossless: boolean
  bitrate: number | null
  channels: number | null
}

export interface AudioDeliveryRequest {
  /** `?format=opus`: this device asked for the transcode. */
  wantsOpus: boolean
  /** `?wait=1`: make the transcode first if it is not there (the preload can wait, a listener cannot). */
  wait: boolean
  /** `?play=<id>`: every range of one play has to get the same bytes. */
  playId: string | null
  /** First byte asked for by the `Range` header, when there is one: tells a play apart from its later ranges. */
  rangeStart?: number | null
}

/**
 * How a request for a transcode was settled, for `Server-Timing`:
 * `hit` served from the cache, `made` transcoded for this request, `miss` not there yet (original
 * served, transcode started), `skip` not worth transcoding, `off` unavailable, `failed`, `sticky`
 * this play already started on the original, `resumed` a play the server no longer remembers asked
 * for bytes only the original has.
 */
export type TranscodeOutcome = 'hit' | 'made' | 'miss' | 'skip' | 'off' | 'failed' | 'sticky' | 'resumed'

export interface AudioDelivery {
  filePath: string
  format: AudioFormat
  contentType?: string
  outcome: TranscodeOutcome | null
}

/**
 * Decides which file answers a request to the audio endpoint: the song itself or its Opus transcode.
 *
 * A transcode that is not on disk yet is never waited for by a listener: the original is sent and the
 * transcode is made in the background for the next time. Since the browser fetches a song in several
 * ranges, that choice then has to hold for the whole play even once the transcode is ready, which is
 * what the play id is for.
 *
 * What a play started on is only remembered in memory (`playback-sessions.ts`), so a restart forgets
 * it. A play nobody remembers that asks for a range in the middle is a play that was already going:
 * when that range lies beyond the end of the transcode, it can only have been going on the original.
 * A range the transcode does have stays ambiguous, and gets the transcode like any new play.
 */
export async function resolveAudioDelivery(
  song: StreamableSong,
  request: AudioDeliveryRequest
): Promise<AudioDelivery> {
  const original = (outcome: TranscodeOutcome | null): AudioDelivery => ({
    filePath: song.filePath,
    format: 'original',
    outcome
  })
  const opus = (filePath: string, outcome: TranscodeOutcome): AudioDelivery => {
    markTranscodingUsed()
    return { filePath, format: 'opus', contentType: TRANSCODE_CONTENT_TYPE, outcome }
  }

  if (!request.wantsOpus) return original(null)

  const startedAs = request.playId ? getPlaybackSessionFormat(request.playId, song.id) : null
  if (startedAs === 'original') return original('sticky')

  if (!shouldTranscode(song)) return original('skip')
  if (!(await getTranscodingStatus()).available) return original('off')

  const stat = await fs.promises.stat(song.filePath).catch(() => null)
  // Nothing to transcode: the stream itself answers 404
  if (!stat?.isFile()) return original(null)

  const source = { filePath: song.filePath, size: stat.size, mtimeMs: stat.mtimeMs }

  const cached = await findCachedTranscode(source)
  if (cached) {
    if (request.playId && startedAs === null && request.rangeStart) {
      const transcoded = await fs.promises.stat(cached).catch(() => null)
      if (transcoded && request.rangeStart >= transcoded.size) return original('resumed')
    }
    return opus(cached, 'hit')
  }

  // A play that began on the transcode whose file is gone meanwhile (evicted, cache cleared) cannot
  // switch to the original mid-song: it is made again, with the same bytes.
  if (request.wait || startedAs === 'opus') {
    const made = await ensureTranscoded(source, song.channels)
    return made ? opus(made, 'made') : original('failed')
  }

  void ensureTranscoded(source, song.channels, { background: true })
  return original('miss')
}

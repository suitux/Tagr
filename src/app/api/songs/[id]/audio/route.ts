import { NextResponse } from 'next/server'
import { isPlayId, trackPlaybackRequest } from '@/features/player/playback-sessions'
import { streamAudioFile } from '@/features/songs/audio-stream'
import { findSongForStreaming } from '@/features/songs/songs.repository'
import { resolveAudioDelivery } from '@/features/transcoding/audio-delivery'

interface RouteParams {
  params: Promise<{
    id: string
  }>
}

function serverTiming(entries: Array<{ name: string; ms: number; description?: string | null }>): string {
  return entries
    .map(({ name, ms, description }) => `${name};dur=${ms.toFixed(1)}${description ? `;desc="${description}"` : ''}`)
    .join(', ')
}

/**
 * Streams a song, with Range support.
 *
 * - `?format=opus` asks for the Opus transcode instead of the file itself (see `features/transcoding`).
 *   It is a request, not a promise: `X-Tagr-Audio-Format` says what was sent.
 * - `?wait=1` waits for a transcode that is not made yet instead of falling back to the original.
 * - `?play=<id>` ties the ranges of one play together, so they all get the same format and can be
 *   counted by the playback diagnostics.
 */
export async function GET(request: Request, { params }: RouteParams) {
  const { id } = await params
  const songId = parseInt(id, 10)

  if (isNaN(songId)) {
    return NextResponse.json({ success: false, error: 'Invalid song ID' }, { status: 400 })
  }

  try {
    const lookupStartedAt = performance.now()
    const song = await findSongForStreaming(songId)
    const lookupMs = performance.now() - lookupStartedAt

    if (!song) {
      return NextResponse.json({ success: false, error: 'Song not found' }, { status: 404 })
    }

    const searchParams = new URL(request.url).searchParams
    const rawPlayId = searchParams.get('play')
    const playId = isPlayId(rawPlayId) ? rawPlayId : null

    const deliveryStartedAt = performance.now()
    const delivery = await resolveAudioDelivery(
      { id: songId, ...song },
      { wantsOpus: searchParams.get('format') === 'opus', wait: searchParams.get('wait') === '1', playId }
    )
    const deliveryMs = performance.now() - deliveryStartedAt

    return await streamAudioFile(delivery.filePath, request.headers.get('range'), {
      contentType: delivery.contentType,
      headers: {
        'X-Tagr-Audio-Format': delivery.format,
        'Server-Timing': serverTiming([
          { name: 'db', ms: lookupMs },
          ...(delivery.outcome ? [{ name: 'transcode', ms: deliveryMs, description: delivery.outcome }] : [])
        ])
      },
      onBytes: playId ? trackPlaybackRequest(playId, songId, delivery.format) : undefined
    })
  } catch (error) {
    console.error('Error streaming audio:', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    )
  }
}

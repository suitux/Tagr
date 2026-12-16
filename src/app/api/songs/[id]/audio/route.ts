import { NextResponse } from 'next/server'
import { isPlayId, trackPlaybackRequest } from '@/features/player/playback-sessions'
import { streamAudioFile } from '@/features/songs/audio-stream'
import { findSongFilePath } from '@/features/songs/songs.repository'

interface RouteParams {
  params: Promise<{
    id: string
  }>
}

/**
 * `?play=<id>` ties the ranges of one play together so they can be counted (playback diagnostics);
 * the browser only sends it when the diagnostics panel is on.
 */
export async function GET(request: Request, { params }: RouteParams) {
  const { id } = await params
  const songId = parseInt(id, 10)

  if (isNaN(songId)) {
    return NextResponse.json({ success: false, error: 'Invalid song ID' }, { status: 400 })
  }

  try {
    const lookupStartedAt = performance.now()
    const song = await findSongFilePath(songId)
    const lookupMs = performance.now() - lookupStartedAt

    if (!song) {
      return NextResponse.json({ success: false, error: 'Song not found' }, { status: 404 })
    }

    const playId = new URL(request.url).searchParams.get('play')

    return await streamAudioFile(song.filePath, request.headers.get('range'), {
      headers: { 'Server-Timing': `db;dur=${lookupMs.toFixed(1)}` },
      onBytes: isPlayId(playId) ? trackPlaybackRequest(playId, songId, 'original') : undefined
    })
  } catch (error) {
    console.error('Error streaming audio:', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    )
  }
}

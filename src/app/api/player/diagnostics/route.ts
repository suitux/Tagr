import { NextResponse } from 'next/server'
import { getPlaybackSessionStats, isPlayId } from '@/features/player/playback-sessions'
import { getSearchParam } from '@/lib/api/search-params'

/**
 * What the server sent for one play (requests and bytes), for the playback diagnostics panel. Only
 * whoever started the play knows its id.
 */
export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams
  const playId = searchParams.get('play')
  const songId = getSearchParam(searchParams, 'songId', 'number', 0)

  if (!isPlayId(playId) || !songId) {
    return NextResponse.json({ success: false, error: 'Invalid play' }, { status: 400 })
  }

  return NextResponse.json({ success: true, stats: getPlaybackSessionStats(playId, songId) })
}

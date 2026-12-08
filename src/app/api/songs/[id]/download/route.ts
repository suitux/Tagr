import path from 'path'
import { NextResponse } from 'next/server'
import { streamAudioFile } from '@/features/songs/audio-stream'
import { findSongFilePath } from '@/features/songs/songs.repository'
import { requireRole } from '@/lib/api/auth-guard'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireRole('listener')
  if (!guard.authorized) return guard.response

  const { id } = await params
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) {
    return NextResponse.json({ success: false, error: 'Invalid song ID' }, { status: 400 })
  }
  try {
    const song = await findSongFilePath(Number(id))
    if (!song) return NextResponse.json({ success: false, error: 'Song not found' }, { status: 404 })

    const response = streamAudioFile(song.filePath, request.headers.get('range'))
    if (response.ok) {
      const filename = path.basename(song.filePath)
      response.headers.set(
        'Content-Disposition',
        `attachment; filename="track"; filename*=UTF-8''${encodeURIComponent(filename).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`
      )
      response.headers.set('Cache-Control', 'private, no-store')
    }
    return response
  } catch (error) {
    console.error('Error downloading audio:', error)
    return NextResponse.json({ success: false, error: 'Unable to download song' }, { status: 500 })
  }
}

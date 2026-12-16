import { NextResponse } from 'next/server'
import { clearTranscodeCache } from '@/features/transcoding/transcode.service'
import { requireRole } from '@/lib/api/auth-guard'

/** Deletes every transcode on disk and stops the ones being made. Nothing else ever empties the cache. */
export async function DELETE() {
  const guard = await requireRole('admin')
  if (!guard.authorized) return guard.response

  try {
    return NextResponse.json({ success: true, cache: await clearTranscodeCache() })
  } catch (error) {
    console.error('Error clearing the transcode cache:', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    )
  }
}

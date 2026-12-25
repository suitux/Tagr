import { NextResponse } from 'next/server'
import { isTranscodeCacheGb } from '@/features/transcoding/domain'
import { clearTranscodeCache, setTranscodeCacheMaxGb } from '@/features/transcoding/transcode.service'
import { requireRole } from '@/lib/api/auth-guard'

/** Sets how much disk the transcodes may take, in GB. Lowering it removes what no longer fits. */
export async function PUT(request: Request) {
  const guard = await requireRole('admin')
  if (!guard.authorized) return guard.response

  try {
    const body = (await request.json()) as { maxGb?: unknown }

    if (!isTranscodeCacheGb(body.maxGb)) {
      return NextResponse.json({ success: false, error: 'Invalid maxGb' }, { status: 400 })
    }

    return NextResponse.json({ success: true, cache: await setTranscodeCacheMaxGb(body.maxGb) })
  } catch (error) {
    console.error('Error updating the transcode cache limit:', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    )
  }
}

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

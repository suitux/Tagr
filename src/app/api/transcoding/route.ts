import { NextResponse } from 'next/server'
import type { TranscodingInfo } from '@/features/transcoding/domain'
import { getTranscodeCacheSummary, getTranscodingStatus } from '@/features/transcoding/transcode.service'
import { hasMinimumRole } from '@/features/users/lib/hasMinimumRole'
import { requireRole } from '@/lib/api/auth-guard'

/**
 * Whether this server can transcode at all, for the streaming setting every user has; an admin also
 * gets what the cache holds.
 */
export async function GET() {
  const guard = await requireRole('listener')
  if (!guard.authorized) return guard.response

  try {
    const info: TranscodingInfo = { status: await getTranscodingStatus() }
    if (hasMinimumRole(guard.session.user.role, 'admin')) info.cache = await getTranscodeCacheSummary()

    return NextResponse.json({ success: true, ...info })
  } catch (error) {
    console.error('Error fetching transcoding status:', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    )
  }
}

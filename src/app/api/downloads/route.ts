import { NextResponse } from 'next/server'
import {
  DOWNLOAD_ERROR_STATUS,
  DownloadError,
  type DownloadErrorCode,
  type DownloadResponse
} from '@/features/downloads/domain'
import { prepareDownload } from '@/features/downloads/downloads.service'
import { BulkResolveError, resolveBulkTargetIds } from '@/features/metadata/bulk-resolver.service'
import { type BulkTarget } from '@/features/songs/bulk-target'
import { requireRole } from '@/lib/api/auth-guard'

function failure(code: DownloadErrorCode, error: string): NextResponse<DownloadResponse> {
  return NextResponse.json({ success: false, code, error }, { status: DOWNLOAD_ERROR_STATUS[code] })
}

function codeOfResolveError(error: BulkResolveError): DownloadErrorCode {
  if (error.status === 401 || error.status === 403) return 'forbidden'
  if (error.status === 404) return 'notFound'
  return 'invalidRequest'
}

/**
 * Prepares the download of a selection of songs: `{ target }` in, the id to fetch it with out
 * (`GET /api/downloads/[id]`). Two steps so that what can go wrong is answered here, as JSON the app
 * can show, and the file itself is then a plain link the browser saves on its own.
 */
export async function POST(request: Request): Promise<NextResponse<DownloadResponse>> {
  const guard = await requireRole('listener')
  if (!guard.authorized) return failure('forbidden', 'Forbidden')

  let target: BulkTarget | undefined
  try {
    target = ((await request.json()) as { target?: BulkTarget } | null)?.target
  } catch {
    return failure('invalidRequest', 'Invalid JSON body')
  }

  if (!target || typeof target !== 'object') return failure('invalidRequest', 'Missing target')

  const userId = guard.session.user.id

  try {
    // Unlimited here so that going over the limit is told apart from any other bad request below
    const songIds = await resolveBulkTargetIds(target, { userId, unlimited: true })
    const download = await prepareDownload(songIds, userId)

    return NextResponse.json({ success: true, download })
  } catch (error) {
    if (error instanceof DownloadError) return failure(error.code, error.message)
    if (error instanceof BulkResolveError) return failure(codeOfResolveError(error), error.message)

    console.error('Error preparing download:', error)
    return failure('unknown', error instanceof Error ? error.message : 'Unknown error')
  }
}

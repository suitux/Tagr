import { NextResponse } from 'next/server'
import { DOWNLOAD_ERROR_STATUS, type DownloadResponse } from '@/features/downloads/domain'
import { findPreparedDownload, openDownloadStream } from '@/features/downloads/downloads.service'
import { requireRole } from '@/lib/api/auth-guard'
import { attachmentDisposition } from '@/lib/content-disposition'

interface RouteParams {
  params: Promise<{ id: string }>
}

/** Streams a download prepared by `POST /api/downloads`: one audio file, or a zip of several. */
export async function GET(request: Request, { params }: RouteParams): Promise<Response> {
  const guard = await requireRole('listener')
  if (!guard.authorized) return guard.response

  const { id } = await params
  const download = findPreparedDownload(id, guard.session.user.id)

  if (!download) {
    return NextResponse.json<DownloadResponse>(
      { success: false, code: 'expired', error: 'This download is no longer available' },
      { status: DOWNLOAD_ERROR_STATUS.expired }
    )
  }

  return new Response(openDownloadStream(download, request.signal), {
    headers: {
      'Content-Type': download.contentType,
      'Content-Length': String(download.totalBytes),
      'Content-Disposition': attachmentDisposition(download.fileName),
      'Cache-Control': 'private, no-store'
    }
  })
}

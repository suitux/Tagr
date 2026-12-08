import { NextResponse } from 'next/server'
import { UPLOAD_ERROR_STATUS, UploadError, type UploadResponse } from '@/features/uploads/domain'
import { saveUploadedSong } from '@/features/uploads/uploads.service'
import { requireRole } from '@/lib/api/auth-guard'

/**
 * Uploads one audio file into a library folder: `POST /api/uploads?folderPath=…&fileName=…` with the
 * file as the raw request body, so it is streamed to disk instead of being held in memory the way
 * `request.formData()` would.
 *
 * This route is left out of the `proxy.ts` matcher, which buffers every body it sees and cuts it at
 * 10 MB. Nothing else guards it, so the role check below is the whole of its authentication.
 */
export async function POST(request: Request) {
  const guard = await requireRole('tagger')
  if (!guard.authorized) return guard.response

  const { searchParams } = new URL(request.url)
  const folderPath = searchParams.get('folderPath') ?? ''
  const fileName = searchParams.get('fileName') ?? ''
  const contentLength = Number(request.headers.get('content-length'))

  try {
    const song = await saveUploadedSong({
      folderPath,
      fileName,
      body: request.body,
      declaredSize: Number.isFinite(contentLength) && contentLength > 0 ? contentLength : null,
      uploadedBy: guard.session.user?.name,
      signal: request.signal
    })

    return NextResponse.json<UploadResponse>({ success: true, song })
  } catch (error) {
    if (error instanceof UploadError) {
      return NextResponse.json<UploadResponse>(
        { success: false, code: error.code, error: error.message },
        { status: UPLOAD_ERROR_STATUS[error.code] }
      )
    }

    console.error('Error uploading song:', error)
    return NextResponse.json<UploadResponse>(
      { success: false, code: 'unknown', error: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    )
  }
}

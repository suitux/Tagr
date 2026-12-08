import axios from 'axios'
import type { UploadErrorCode, UploadResponse } from './domain'

export type UploadSongOutcome =
  | { status: 'done' }
  | { status: 'cancelled' }
  | { status: 'failed'; code: UploadErrorCode }

interface UploadSongParams {
  file: File
  folderPath: string
  signal: AbortSignal
  onProgress: (loadedBytes: number) => void
}

/**
 * Sends one file as the raw body of `POST /api/uploads`. Plain axios rather than the shared `api`
 * instance: its interceptor flattens every failure into a message, and the error code is needed here.
 */
export async function uploadSong({
  file,
  folderPath,
  signal,
  onProgress
}: UploadSongParams): Promise<UploadSongOutcome> {
  try {
    const { data } = await axios.post<UploadResponse>('/api/uploads', file, {
      params: { folderPath, fileName: file.name },
      headers: { 'Content-Type': 'application/octet-stream' },
      signal,
      timeout: 0,
      validateStatus: () => true,
      onUploadProgress: event => onProgress(event.loaded)
    })

    if (data?.success === true) return { status: 'done' }
    // No code means the answer did not come from the upload itself: signed out, wrong role, a proxy in between
    return { status: 'failed', code: (data && 'code' in data && data.code) || 'unknown' }
  } catch (error) {
    if (axios.isCancel(error) || signal.aborted) return { status: 'cancelled' }
    return { status: 'failed', code: 'unknown' }
  }
}

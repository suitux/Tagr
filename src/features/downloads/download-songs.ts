import axios from 'axios'
import type { BulkTarget } from '@/features/songs/bulk-target'
import type { DownloadErrorCode, DownloadResponse, DownloadSummary } from './domain'

export type DownloadSongsOutcome =
  | { status: 'started'; download: DownloadSummary }
  | { status: 'failed'; code: DownloadErrorCode }

/** The server names the file (`Content-Disposition`); an empty `download` only says "save, don't open". */
function saveFromUrl(url: string): void {
  const link = document.createElement('a')
  link.href = url
  link.download = ''
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

/**
 * Asks the server to prepare the download of `target`, then hands its URL to the browser, which
 * saves it like any other file: one song as the audio file, several as a zip.
 *
 * Plain axios rather than the shared `api` instance: its interceptor flattens every failure into a
 * message, and the error code is needed here.
 */
export async function downloadSongs(target: BulkTarget): Promise<DownloadSongsOutcome> {
  try {
    const { data } = await axios.post<DownloadResponse>(
      '/api/downloads',
      { target },
      { timeout: 0, validateStatus: () => true }
    )

    if (data?.success !== true) {
      // No code means the answer did not come from the route itself: signed out, a proxy in between
      return { status: 'failed', code: (data && 'code' in data && data.code) || 'unknown' }
    }

    saveFromUrl(`/api/downloads/${data.download.id}`)
    return { status: 'started', download: data.download }
  } catch {
    return { status: 'failed', code: 'unknown' }
  }
}

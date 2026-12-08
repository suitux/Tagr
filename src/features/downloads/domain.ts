/** Why a download could not be prepared; the client turns it into a translated message. */
export const DOWNLOAD_ERROR_CODES = [
  'invalidRequest',
  /** A private playlist of someone else. */
  'forbidden',
  /** Nothing left to send: the songs are gone, in the trash, or their files are missing from disk. */
  'notFound',
  'tooMany',
  /** The prepared download is no longer kept (or never was); it has to be requested again. */
  'expired',
  'unknown'
] as const

export type DownloadErrorCode = (typeof DOWNLOAD_ERROR_CODES)[number]

export class DownloadError extends Error {
  constructor(
    public code: DownloadErrorCode,
    message: string
  ) {
    super(message)
  }
}

export const DOWNLOAD_ERROR_STATUS: Record<DownloadErrorCode, number> = {
  invalidRequest: 400,
  forbidden: 403,
  notFound: 404,
  tooMany: 413,
  expired: 410,
  unknown: 500
}

/** What the browser is about to receive from `GET /api/downloads/[id]`. */
export interface DownloadSummary {
  id: string
  /** Songs it holds: one is sent as the audio file itself, several as a zip. */
  count: number
  fileName: string
  totalBytes: number
}

export type DownloadResponse =
  | { success: true; download: DownloadSummary }
  | { success: false; code: DownloadErrorCode; error: string }

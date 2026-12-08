export const DEFAULT_UPLOAD_MAX_FILE_SIZE_MB = 500

/** Why a file could not be uploaded; the client turns it into a translated message. */
export const UPLOAD_ERROR_CODES = [
  /** Not one of the audio formats Tagr reads. */
  'unsupportedType',
  /** Empty, hidden, or carrying a path instead of a plain file name. */
  'invalidName',
  'outsideLibrary',
  'folderNotFound',
  /** A file with that name is already in the folder; uploads never overwrite. */
  'conflict',
  'tooLarge',
  /** The upload arrived whole but is not audio Tagr can read. */
  'unreadable',
  /** The music folder is mounted read-only, or the server may not write to it. */
  'readOnly',
  'noSpace',
  /** The browser gave up half way: cancelled, tab closed, connection lost. */
  'aborted',
  'unknown'
] as const

export type UploadErrorCode = (typeof UPLOAD_ERROR_CODES)[number]

export class UploadError extends Error {
  constructor(
    public code: UploadErrorCode,
    message: string
  ) {
    super(message)
  }
}

export const UPLOAD_ERROR_STATUS: Record<UploadErrorCode, number> = {
  unsupportedType: 415,
  invalidName: 400,
  outsideLibrary: 403,
  folderNotFound: 404,
  conflict: 409,
  tooLarge: 413,
  unreadable: 422,
  readOnly: 500,
  noSpace: 507,
  // nginx's "client closed request"; nobody is left to read it
  aborted: 499,
  unknown: 500
}

export interface UploadedSong {
  id: number
  fileName: string
  folderPath: string
}

export type UploadResponse =
  | { success: true; song: UploadedSong }
  | { success: false; code: UploadErrorCode; error: string }

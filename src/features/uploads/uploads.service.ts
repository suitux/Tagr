import { type AudioFileMetadata, readAudioMetadata } from 'audiotagr'
import { randomUUID } from 'crypto'
import { constants, createWriteStream } from 'fs'
import fs from 'fs/promises'
import path from 'path'
import { Readable, Transform } from 'stream'
import { pipeline } from 'stream/promises'
import type { ReadableStream as NodeWebReadableStream } from 'stream/web'
import { saveScannedSong } from '@/features/metadata/metadata-scan.service'
import { toSongCreateInput } from '@/features/metadata/song-create-input.adapter'
import { resolveLibraryFolder } from '@/features/songs/library-paths'
import { getMusicFolders, isMusicFile, UPLOADS_FOLDER_NAME } from '@/features/songs/song-file-helpers'
import { findSongByFilePath } from '@/features/songs/songs.repository'
import { DEFAULT_UPLOAD_MAX_FILE_SIZE_MB, UploadError, type UploadedSong } from './domain'

const DAY_MS = 24 * 60 * 60 * 1000

/** A partial upload older than this belongs to a request that died with the server. */
const STALE_PARTIAL_MS = DAY_MS

/** Longest file name the common filesystems take, in bytes. */
const MAX_FILE_NAME_BYTES = 255

const READ_ONLY_CODES = new Set(['EROFS', 'EACCES', 'EPERM'])

export function getUploadMaxFileSizeBytes(): number {
  const megabytes = Number(process.env.UPLOAD_MAX_FILE_SIZE_MB)
  const limit = Number.isFinite(megabytes) && megabytes > 0 ? megabytes : DEFAULT_UPLOAD_MAX_FILE_SIZE_MB
  return Math.floor(limit * 1024 * 1024)
}

/** The name is the client's: it must be a plain file name, never a way to pick another folder. */
function assertValidFileName(fileName: string): void {
  const isPlainName =
    fileName.length > 0 &&
    Buffer.byteLength(fileName) <= MAX_FILE_NAME_BYTES &&
    !/[/\\\0]/.test(fileName) &&
    path.basename(fileName) === fileName &&
    !fileName.startsWith('.')

  if (!isPlainName) throw new UploadError('invalidName', 'Invalid file name')
  if (!isMusicFile(fileName)) throw new UploadError('unsupportedType', 'Not a supported audio file')
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath)
    return true
  } catch {
    return false
  }
}

/** Turns the filesystem errors a user can act on into an `UploadError`; anything else is rethrown as is. */
function toUploadError(error: unknown): unknown {
  if (error instanceof UploadError) return error

  const code = (error as NodeJS.ErrnoException)?.code
  if (code && READ_ONLY_CODES.has(code)) {
    return new UploadError('readOnly', 'The music folder is read-only or the server lacks permission to write to it')
  }
  if (code === 'ENOSPC' || code === 'EDQUOT') return new UploadError('noSpace', 'No space left in the music folder')

  return error
}

/** Counts what goes through and stops the upload the moment it outgrows the limit. */
function limitSize(maxBytes: number, onByteCount: (bytes: number) => void): Transform {
  let received = 0

  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      received += chunk.length
      onByteCount(received)

      if (received > maxBytes) {
        callback(new UploadError('tooLarge', 'The file is larger than the upload limit'))
        return
      }
      callback(null, chunk)
    }
  })
}

/**
 * Puts the finished upload in place without ever replacing a file. A hard link fails if the name is
 * taken, which closes the gap between "is it free?" and the move when two people upload the same
 * name. Filesystems without hard links (exFAT, some network shares) fall back to check-then-rename.
 */
async function moveIntoPlace(partialPath: string, targetPath: string): Promise<void> {
  const conflict = () => new UploadError('conflict', 'A file with that name already exists in the folder')

  try {
    await fs.link(partialPath, targetPath)
    await fs.unlink(partialPath)
    return
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw conflict()
  }

  if (await pathExists(targetPath)) throw conflict()

  try {
    await fs.rename(partialPath, targetPath)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error
    try {
      await fs.copyFile(partialPath, targetPath, constants.COPYFILE_EXCL)
    } catch (copyError) {
      if ((copyError as NodeJS.ErrnoException).code === 'EEXIST') throw conflict()
      throw copyError
    }
    await fs.unlink(partialPath)
  }
}

/**
 * `readAudioMetadata` does not throw on a file that merely has an audio extension: it comes back with
 * nothing in it. A scan lists such a file anyway because it is already in the library; an upload is
 * the moment to turn it away.
 */
function hasAudioStream(metadata: AudioFileMetadata): boolean {
  return [metadata.duration, metadata.bitrate, metadata.sampleRate, metadata.codec].some(value => !!value)
}

export interface SaveUploadedSongParams {
  /** Absolute path of the library folder the file goes into; it must already exist. */
  folderPath: string
  fileName: string
  body: ReadableStream<Uint8Array> | null
  /** The `Content-Length` the client announced, to turn an oversized file away before reading it. */
  declaredSize?: number | null
  /** Username of whoever is uploading, kept on the song. */
  uploadedBy?: string | null
  signal?: AbortSignal
}

/**
 * Streams an upload to `<root>/__tagr_uploads__/<uuid>.part`, moves it into the folder once it is
 * whole, and scans just that file into the database. Whatever goes wrong, neither a partial file
 * nor a file without a `Song` row is left behind.
 */
export async function saveUploadedSong({
  folderPath,
  fileName,
  body,
  declaredSize,
  uploadedBy,
  signal
}: SaveUploadedSongParams): Promise<UploadedSong> {
  assertValidFileName(fileName)

  const folder = await resolveLibraryFolder(folderPath)
  if (!folder.ok) {
    throw new UploadError(
      folder.code,
      folder.code === 'outsideLibrary' ? 'The folder is outside the music folders' : 'The folder does not exist'
    )
  }

  const maxBytes = getUploadMaxFileSizeBytes()
  if (declaredSize != null && declaredSize > maxBytes) {
    throw new UploadError('tooLarge', 'The file is larger than the upload limit')
  }
  if (!body) throw new UploadError('unreadable', 'The upload is empty')

  const targetPath = path.join(folder.path, fileName)
  // Cheap early answer; `moveIntoPlace` is what actually guarantees nothing is overwritten
  if (await pathExists(targetPath)) {
    throw new UploadError('conflict', 'A file with that name already exists in the folder')
  }

  const partialDir = path.join(folder.root, UPLOADS_FOLDER_NAME)
  const partialPath = path.join(partialDir, `${randomUUID()}.part`)
  let received = 0

  try {
    await fs.mkdir(partialDir, { recursive: true })
    await pipeline(
      Readable.fromWeb(body as unknown as NodeWebReadableStream<Uint8Array>),
      limitSize(maxBytes, bytes => (received = bytes)),
      createWriteStream(partialPath, { flags: 'wx' }),
      { signal }
    )

    if (received === 0) throw new UploadError('unreadable', 'The upload is empty')

    await moveIntoPlace(partialPath, targetPath)
  } catch (error) {
    await fs.rm(partialPath, { force: true }).catch(() => undefined)
    if (signal?.aborted) throw new UploadError('aborted', 'The upload was cancelled')
    throw toUploadError(error)
  } finally {
    // Not left lying around in the music folder; fails, as it should, while another upload is in there
    await fs.rmdir(partialDir).catch(() => undefined)
  }

  try {
    const metadata = await readAudioMetadata(targetPath).catch(() => null)
    if (!metadata || !hasAudioStream(metadata)) {
      throw new UploadError('unreadable', 'The file is not audio Tagr can read')
    }

    // Stamped in the same write as the song itself; a later scan or tag edit leaves both fields alone
    await saveScannedSong({ ...toSongCreateInput(metadata), uploadedAt: new Date(), uploadedBy: uploadedBy ?? null })

    const song = await findSongByFilePath(targetPath)
    if (!song) throw new Error('The uploaded song was not saved')

    return { id: song.id, fileName: song.fileName, folderPath: song.folderPath }
  } catch (error) {
    await fs.rm(targetPath, { force: true }).catch(() => undefined)
    throw toUploadError(error)
  }
}

/** Deletes the partial uploads a crash or a restart left behind, and the folder once it is empty. */
export async function removeStalePartialUploads(): Promise<number> {
  const cutoff = Date.now() - STALE_PARTIAL_MS
  let removed = 0

  for (const root of getMusicFolders()) {
    const partialDir = path.join(path.resolve(root), UPLOADS_FOLDER_NAME)

    let names: string[]
    try {
      names = await fs.readdir(partialDir)
    } catch {
      continue
    }

    for (const name of names) {
      const partialPath = path.join(partialDir, name)
      try {
        const stats = await fs.stat(partialPath)
        if (!stats.isFile() || stats.mtimeMs > cutoff) continue
        await fs.unlink(partialPath)
        removed++
      } catch (error) {
        console.error(`Failed to remove the partial upload ${partialPath}:`, error)
      }
    }

    // Fails, as it should, while an upload is still being written there
    await fs.rmdir(partialDir).catch(() => undefined)
  }

  return removed
}

export async function runUploadsMaintenance(): Promise<void> {
  try {
    await removeStalePartialUploads()
  } catch (error) {
    console.error('Uploads maintenance failed:', error)
  }
}

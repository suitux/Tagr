import { makeZip, predictLength } from 'client-zip'
import { randomUUID } from 'crypto'
import fs from 'fs'
import path from 'path'
import { Readable } from 'stream'
import { BULK_RESOLVE_LIMIT } from '@/features/songs/bulk-target'
import { MIME_TYPES } from '@/features/songs/domain'
import { findSongFilePathsByIds } from '@/features/songs/songs.repository'
import { DownloadError, type DownloadSummary } from './domain'

interface DownloadFile {
  filePath: string
  /** Its path inside the archive, always with `/`. */
  name: string
  size: number
  modifiedAt: Date
}

export interface PreparedDownload extends DownloadSummary {
  userId: string
  contentType: string
  files: DownloadFile[]
  expiresAt: number
}

/** Long enough to start the download, retry it or let a download manager ask for it again. */
const DOWNLOAD_TTL_MS = 10 * 60 * 1000
const MAX_PREPARED_DOWNLOADS = 50
const STAT_CONCURRENCY = 32
const READ_CHUNK_BYTES = 256 * 1024
const FALLBACK_ARCHIVE_NAME = 'tagr'

/** On globalThis for the same reason as the scan jobs: shared by both routes, kept across hot reloads. */
function getStore(): Map<string, PreparedDownload> {
  const globalRef = globalThis as typeof globalThis & { __preparedDownloads?: Map<string, PreparedDownload> }
  globalRef.__preparedDownloads ??= new Map()
  return globalRef.__preparedDownloads
}

function pruneStore(store: Map<string, PreparedDownload>): void {
  const now = Date.now()
  for (const [id, download] of store) {
    if (download.expiresAt <= now) store.delete(id)
  }

  // A Map iterates in insertion order, so the first keys are the oldest downloads
  for (const id of store.keys()) {
    if (store.size < MAX_PREPARED_DOWNLOADS) break
    store.delete(id)
  }
}

/** Sizes are read from disk rather than from the `Song` rows: the Content-Length has to be exact. */
async function statFiles(filePaths: string[]): Promise<Omit<DownloadFile, 'name'>[]> {
  const files: Omit<DownloadFile, 'name'>[] = []

  for (let start = 0; start < filePaths.length; start += STAT_CONCURRENCY) {
    const batch = await Promise.all(
      filePaths.slice(start, start + STAT_CONCURRENCY).map(async filePath => {
        try {
          const stats = await fs.promises.stat(filePath)
          return stats.isFile() && stats.size > 0 ? { filePath, size: stats.size, modifiedAt: stats.mtime } : null
        } catch {
          return null
        }
      })
    )

    for (const file of batch) {
      if (file) files.push(file)
    }
  }

  return files
}

/** The deepest folder every file sits under. */
function findCommonFolder(filePaths: string[]): string {
  let common = path.dirname(filePaths[0]).split(path.sep)

  for (const filePath of filePaths) {
    const segments = path.dirname(filePath).split(path.sep)
    let shared = 0
    while (shared < common.length && shared < segments.length && common[shared] === segments[shared]) shared++
    common = common.slice(0, shared)
  }

  return common.join(path.sep) || path.sep
}

/**
 * Works out what `GET /api/downloads/[id]` will send for these songs and keeps it for a while.
 * One song is sent as the audio file itself; several as a zip that keeps the folders below the one
 * they have in common, which also names the archive. Trashed songs and files missing from disk are
 * left out.
 */
export async function prepareDownload(songIds: number[], userId: string): Promise<DownloadSummary> {
  if (songIds.length > BULK_RESOLVE_LIMIT) {
    throw new DownloadError('tooMany', `Too many songs (limit: ${BULK_RESOLVE_LIMIT})`)
  }

  const found = await statFiles(await findSongFilePathsByIds(songIds))
  if (found.length === 0) throw new DownloadError('notFound', 'None of the songs can be downloaded')

  const commonFolder = findCommonFolder(found.map(file => file.filePath))
  const files = found
    .map(file => ({ ...file, name: path.relative(commonFolder, file.filePath).split(path.sep).join('/') }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))

  const single = files.length === 1 ? files[0] : null

  const download: PreparedDownload = {
    id: randomUUID(),
    userId,
    count: files.length,
    files,
    expiresAt: Date.now() + DOWNLOAD_TTL_MS,
    ...(single
      ? {
          fileName: single.name,
          contentType: MIME_TYPES[path.extname(single.name).toLowerCase()] ?? 'application/octet-stream',
          totalBytes: single.size
        }
      : {
          fileName: `${path.basename(commonFolder) || FALLBACK_ARCHIVE_NAME}.zip`,
          contentType: 'application/zip',
          totalBytes: Number(predictLength(files.map(({ name, size }) => ({ name, size }))))
        })
  }

  const store = getStore()
  pruneStore(store)
  store.set(download.id, download)

  const { id, count, fileName, totalBytes } = download
  return { id, count, fileName, totalBytes }
}

/** Not single-use: a browser may ask again for the same download when it is retried. */
export function findPreparedDownload(id: string, userId: string): PreparedDownload | null {
  const download = getStore().get(id)
  if (!download || download.userId !== userId || download.expiresAt <= Date.now()) return null
  return download
}

/**
 * Reads exactly the bytes the Content-Length was computed from. A file that shrank since then fails
 * the download instead of leaving the response short of what its headers promised.
 */
async function* readFile(file: DownloadFile, signal?: AbortSignal): AsyncGenerator<Buffer> {
  const stream = fs.createReadStream(file.filePath, { end: file.size - 1, highWaterMark: READ_CHUNK_BYTES, signal })
  let sent = 0

  for await (const chunk of stream) {
    sent += chunk.length
    yield chunk
  }

  if (sent !== file.size) throw new Error(`"${file.filePath}" changed while it was being downloaded`)
}

/** One file open at a time: the next one is only asked for once the previous is fully in the archive. */
async function* zipEntries(files: DownloadFile[], signal?: AbortSignal) {
  let reading: AsyncGenerator<Buffer> | undefined

  try {
    for (const file of files) {
      reading = readFile(file, signal)
      yield { name: file.name, lastModified: file.modifiedAt, size: file.size, input: reading }
    }
  } catch {
    // client-zip throws in here when the browser cancels the download; nobody is left to tell
  } finally {
    // ...and it does not close the file it was reading, so that is done here
    await reading?.return(undefined)
  }
}

/**
 * The body of the download, read from disk as the browser takes it: nothing is buffered beyond a
 * chunk, whatever the size. The zip stores the files as they are, audio being compressed already.
 *
 * Archives over 4 GB are Zip64 and open everywhere. The one known gap is a single *song* over 4 GB
 * inside a zip, which macOS's Archive Utility (`ditto`) refuses while `unzip`, 7-Zip and Python's
 * zipfile read it: client-zip only learns a file's checksum after writing it.
 */
export function openDownloadStream(download: PreparedDownload, signal?: AbortSignal): ReadableStream<Uint8Array> {
  if (download.files.length === 1) {
    return Readable.toWeb(Readable.from(readFile(download.files[0], signal))) as ReadableStream<Uint8Array>
  }

  return makeZip(zipEntries(download.files, signal))
}

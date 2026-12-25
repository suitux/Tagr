import fs from 'fs'
import path from 'path'
import { pipeline, Readable, Transform } from 'stream'
import { promisify } from 'util'
import { NextResponse } from 'next/server'
import { MIME_TYPES } from '@/features/songs/domain'

const openFile = promisify(fs.open)

export interface ByteRange {
  start: number
  end: number
}

export interface AudioStreamOptions {
  /** Overrides the type guessed from the file extension (a cached transcode is not named after its codec). */
  contentType?: string
  /** Extra response headers, e.g. `Server-Timing`. */
  headers?: Record<string, string>
  /** Called with the size of every chunk the client actually pulled, for the playback diagnostics. */
  onBytes?: (bytes: number) => void
}

/**
 * Reads a single `Range: bytes=…` header against a file of `size` bytes: `null` when there is no
 * usable range (serve the whole file), `'unsatisfiable'` when it starts past the end (416).
 * An end past the file is clamped rather than refused, as RFC 9110 asks.
 */
export function parseByteRange(header: string | null, size: number): ByteRange | 'unsatisfiable' | null {
  if (!header) return null

  const match = header.match(/^bytes=(\d*)-(\d*)$/)
  if (!match || (match[1] === '' && match[2] === '')) return 'unsatisfiable'

  // `bytes=-500`: the last 500 bytes
  if (match[1] === '') {
    const suffix = parseInt(match[2], 10)
    if (suffix === 0 || size === 0) return 'unsatisfiable'
    return { start: Math.max(size - suffix, 0), end: size - 1 }
  }

  const start = parseInt(match[1], 10)
  if (start >= size) return 'unsatisfiable'

  const end = match[2] === '' ? size - 1 : Math.min(parseInt(match[2], 10), size - 1)
  if (end < start) return 'unsatisfiable'

  return { start, end }
}

/**
 * `Readable.toWeb` reads from disk only as fast as the client takes the bytes. The hand-rolled bridge
 * this replaces pushed every chunk as soon as it was read, so a slow phone made the server hold the
 * rest of the file in memory.
 */
function toWebStream(fileStream: fs.ReadStream, onBytes?: (bytes: number) => void): ReadableStream<Uint8Array> {
  if (!onBytes) return Readable.toWeb(fileStream) as unknown as ReadableStream<Uint8Array>

  const counter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      onBytes(chunk.length)
      callback(null, chunk)
    }
  })
  // pipeline (not pipe) so a client that goes away also closes the file
  pipeline(fileStream, counter, () => undefined)

  return Readable.toWeb(counter) as unknown as ReadableStream<Uint8Array>
}

/**
 * Opened before answering: once open, a file that is deleted meanwhile (a transcode evicted from the
 * cache) can still be read to its end. Null when it is not there.
 */
async function openAudioFile(filePath: string): Promise<{ fd: number; size: number } | null> {
  const stat = await fs.promises.stat(filePath).catch(() => null)
  if (!stat?.isFile()) return null

  const fd = await openFile(filePath, 'r').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  return fd === null ? null : { fd, size: stat.size }
}

export async function streamAudioFile(
  filePath: string,
  rangeHeader: string | null,
  options: AudioStreamOptions = {}
): Promise<NextResponse> {
  const file = await openAudioFile(filePath)

  if (!file) {
    return NextResponse.json({ success: false, error: 'File not found on disk' }, { status: 404 })
  }

  const { fd, size: fileSize } = file
  const contentType =
    options.contentType ?? MIME_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream'
  const baseHeaders = {
    'Accept-Ranges': 'bytes',
    'Content-Type': contentType,
    'Cache-Control': 'private, max-age=3600',
    ...options.headers
  }

  const range = parseByteRange(rangeHeader, fileSize)

  if (range === 'unsatisfiable') {
    fs.close(fd, () => undefined)
    return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${fileSize}` } })
  }

  if (range) {
    const stream = fs.createReadStream(filePath, { fd, start: range.start, end: range.end })

    return new NextResponse(toWebStream(stream, options.onBytes), {
      status: 206,
      headers: {
        ...baseHeaders,
        'Content-Range': `bytes ${range.start}-${range.end}/${fileSize}`,
        'Content-Length': String(range.end - range.start + 1)
      }
    })
  }

  return new NextResponse(toWebStream(fs.createReadStream(filePath, { fd, start: 0 }), options.onBytes), {
    headers: { ...baseHeaders, 'Content-Length': String(fileSize) }
  })
}

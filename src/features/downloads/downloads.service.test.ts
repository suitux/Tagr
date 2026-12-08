// @vitest-environment node
import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BULK_RESOLVE_LIMIT } from '@/features/songs/bulk-target'
import { findPreparedDownload, openDownloadStream, prepareDownload } from './downloads.service'

const { findSongFilePathsByIds } = vi.hoisted(() => ({ findSongFilePathsByIds: vi.fn() }))

vi.mock('@/features/songs/songs.repository', () => ({ findSongFilePathsByIds }))

const USER = 'user-1'

let musicRoot = ''

async function addSong(relativePath: string, content: string): Promise<string> {
  const filePath = path.join(musicRoot, relativePath)
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, content)
  return filePath
}

/** Prepares a download of these files, as if the selection had resolved to them. */
async function prepare(filePaths: string[]) {
  findSongFilePathsByIds.mockResolvedValue(filePaths)
  const summary = await prepareDownload(
    filePaths.map((_, index) => index + 1),
    USER
  )
  return { summary, download: findPreparedDownload(summary.id, USER)! }
}

async function readAll(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const chunks: Uint8Array[] = []
  for await (const chunk of stream as unknown as AsyncIterable<Uint8Array>) chunks.push(chunk)
  return Buffer.concat(chunks)
}

/** File names listed in the central directory of a zip, which is what unzip tools go by. */
function listZipEntries(zip: Buffer): string[] {
  const endOfDirectory = zip.length - 22
  expect(zip.readUInt32LE(endOfDirectory)).toBe(0x06054b50)

  const total = zip.readUInt16LE(endOfDirectory + 10)
  let offset = zip.readUInt32LE(endOfDirectory + 16)
  const names: string[] = []

  for (let i = 0; i < total; i++) {
    expect(zip.readUInt32LE(offset)).toBe(0x02014b50)
    const nameLength = zip.readUInt16LE(offset + 28)
    const extraLength = zip.readUInt16LE(offset + 30)
    const commentLength = zip.readUInt16LE(offset + 32)
    names.push(zip.subarray(offset + 46, offset + 46 + nameLength).toString('utf8'))
    offset += 46 + nameLength + extraLength + commentLength
  }

  return names
}

beforeEach(async () => {
  musicRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'tagr-downloads-'))
})

afterEach(async () => {
  vi.useRealTimers()
  await fs.rm(musicRoot, { recursive: true, force: true })
})

describe('prepareDownload', () => {
  it('sends a single song as the audio file itself', async () => {
    const filePath = await addSong('Artist/Album/01 Canción.mp3', 'mp3-bytes')

    const { summary, download } = await prepare([filePath])

    expect(summary).toEqual({ id: summary.id, count: 1, fileName: '01 Canción.mp3', totalBytes: 9 })
    expect(download.contentType).toBe('audio/mpeg')
    expect((await readAll(openDownloadStream(download))).toString()).toBe('mp3-bytes')
  })

  it('sends several songs as a zip that keeps the folders below their common one', async () => {
    const paths = [
      await addSong('Artist/Album B/01 Intro.flac', 'second-album'),
      await addSong('Artist/Album A/01 Intro.flac', 'first-album'),
      await addSong('Artist/Album A/02 Песня.flac', 'cyrillic-name')
    ]

    const { summary, download } = await prepare(paths)
    const zip = await readAll(openDownloadStream(download))

    expect(summary.count).toBe(3)
    expect(summary.fileName).toBe('Artist.zip')
    expect(download.contentType).toBe('application/zip')
    // The Content-Length is announced before a single byte is read, so it has to be exact
    expect(zip.length).toBe(summary.totalBytes)
    expect(listZipEntries(zip)).toEqual(['Album A/01 Intro.flac', 'Album A/02 Песня.flac', 'Album B/01 Intro.flac'])
    // Stored, not compressed: the audio is in the archive byte for byte
    expect(zip.includes('first-album')).toBe(true)
    expect(zip.includes('cyrillic-name')).toBe(true)
  })

  it('names the zip after the folder when every song is in the same one', async () => {
    const paths = [await addSong('Artist/Album/02.mp3', 'two'), await addSong('Artist/Album/01.mp3', 'one')]

    const { summary, download } = await prepare(paths)

    expect(summary.fileName).toBe('Album.zip')
    expect(listZipEntries(await readAll(openDownloadStream(download)))).toEqual(['01.mp3', '02.mp3'])
  })

  it('leaves out files that are missing from disk or empty', async () => {
    const present = await addSong('Album/01.mp3', 'one')
    const empty = await addSong('Album/02.mp3', '')

    const { summary } = await prepare([present, empty, path.join(musicRoot, 'Album/03.mp3')])

    expect(summary).toMatchObject({ count: 1, fileName: '01.mp3' })
  })

  it('fails with notFound when no song is left to send', async () => {
    findSongFilePathsByIds.mockResolvedValue([path.join(musicRoot, 'gone.mp3')])

    await expect(prepareDownload([1], USER)).rejects.toMatchObject({ code: 'notFound' })
  })

  it('refuses more songs than a bulk operation takes, before looking any of them up', async () => {
    findSongFilePathsByIds.mockClear()
    const songIds = Array.from({ length: BULK_RESOLVE_LIMIT + 1 }, (_, index) => index)

    await expect(prepareDownload(songIds, USER)).rejects.toMatchObject({ code: 'tooMany' })
    expect(findSongFilePathsByIds).not.toHaveBeenCalled()
  })
})

describe('findPreparedDownload', () => {
  it('only gives a download back to the user who prepared it', async () => {
    const { summary } = await prepare([await addSong('01.mp3', 'one')])

    expect(findPreparedDownload(summary.id, USER)).not.toBeNull()
    expect(findPreparedDownload(summary.id, 'someone-else')).toBeNull()
    expect(findPreparedDownload('unknown-id', USER)).toBeNull()
  })

  it('forgets a download once it has expired', async () => {
    const { summary } = await prepare([await addSong('01.mp3', 'one')])

    vi.useFakeTimers()
    vi.setSystemTime(Date.now() + 11 * 60 * 1000)

    expect(findPreparedDownload(summary.id, USER)).toBeNull()
  })
})

describe('openDownloadStream', () => {
  it('fails instead of sending fewer bytes than announced when a file shrank meanwhile', async () => {
    const paths = [await addSong('01.mp3', 'one-one-one'), await addSong('02.mp3', 'two')]
    const { download } = await prepare(paths)

    await fs.writeFile(paths[0], 'one')

    await expect(readAll(openDownloadStream(download))).rejects.toThrow(/changed while it was being downloaded/)
  })

  it('can be cancelled half way', async () => {
    const paths = [await addSong('01.mp3', 'one'), await addSong('02.mp3', 'two')]
    const { download } = await prepare(paths)

    const reader = openDownloadStream(download).getReader()
    await reader.read()

    await expect(reader.cancel()).resolves.toBeUndefined()
  })
})

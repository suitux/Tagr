// @vitest-environment node
import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { removeStalePartialUploads, saveUploadedSong } from './uploads.service'

const { readAudioMetadata, saveScannedSong } = vi.hoisted(() => ({
  readAudioMetadata: vi.fn(),
  saveScannedSong: vi.fn()
}))

let musicRoot = ''

vi.mock('audiotagr', () => ({ readAudioMetadata }))

vi.mock('@/features/songs/song-file-helpers', async importOriginal => ({
  ...(await importOriginal<typeof import('@/features/songs/song-file-helpers')>()),
  getMusicFolders: () => [musicRoot]
}))

vi.mock('@/features/metadata/metadata-scan.service', () => ({ saveScannedSong }))

vi.mock('@/features/metadata/song-create-input.adapter', () => ({
  toSongCreateInput: (metadata: unknown) => metadata
}))

vi.mock('@/features/songs/songs.repository', () => ({
  findSongByFilePath: async (filePath: string) => ({
    id: 1,
    filePath,
    fileName: path.basename(filePath),
    folderPath: path.dirname(filePath)
  })
}))

function bodyOf(content: string | Uint8Array): ReadableStream<Uint8Array> {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content
  return new ReadableStream({
    start(controller) {
      if (bytes.length > 0) controller.enqueue(bytes)
      controller.close()
    }
  })
}

async function exists(filePath: string): Promise<boolean> {
  return fs.access(filePath).then(
    () => true,
    () => false
  )
}

const partialDir = () => path.join(musicRoot, '__tagr_uploads__')

/** Nothing half-written may survive an upload, whether it worked or not; nor the folder it was in. */
async function expectNoPartials() {
  expect(await exists(partialDir())).toBe(false)
}

describe('saveUploadedSong', () => {
  let album = ''

  beforeEach(async () => {
    musicRoot = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'tagr-uploads-')))
    album = path.join(musicRoot, 'Album')
    await fs.mkdir(album)

    readAudioMetadata.mockReset().mockResolvedValue({ duration: 2, bitrate: 64000, sampleRate: 44100, codec: 'MP3' })
    saveScannedSong.mockReset().mockResolvedValue('added')
    vi.unstubAllEnvs()
  })

  afterEach(async () => {
    await fs.rm(musicRoot, { recursive: true, force: true })
  })

  it('writes the file into the folder and scans it, stamped with when and by whom', async () => {
    const before = Date.now()
    const song = await saveUploadedSong({
      folderPath: album,
      fileName: 'song.mp3',
      body: bodyOf('audio'),
      uploadedBy: 'ana'
    })

    expect(song).toEqual({ id: 1, fileName: 'song.mp3', folderPath: album })
    expect(await fs.readFile(path.join(album, 'song.mp3'), 'utf8')).toBe('audio')
    expect(readAudioMetadata).toHaveBeenCalledWith(path.join(album, 'song.mp3'))
    expect(saveScannedSong).toHaveBeenCalledTimes(1)
    const saved = saveScannedSong.mock.calls[0][0]
    expect(saved.uploadedBy).toBe('ana')
    expect(saved.uploadedAt.getTime()).toBeGreaterThanOrEqual(before)
    await expectNoPartials()
  })

  it('accepts a music folder itself as the destination', async () => {
    await saveUploadedSong({ folderPath: musicRoot, fileName: 'song.flac', body: bodyOf('audio') })
    expect(await exists(path.join(musicRoot, 'song.flac'))).toBe(true)
  })

  it('never overwrites a file that is already there', async () => {
    await fs.writeFile(path.join(album, 'song.mp3'), 'original')

    await expect(
      saveUploadedSong({ folderPath: album, fileName: 'song.mp3', body: bodyOf('newcomer') })
    ).rejects.toMatchObject({ code: 'conflict' })

    expect(await fs.readFile(path.join(album, 'song.mp3'), 'utf8')).toBe('original')
    expect(saveScannedSong).not.toHaveBeenCalled()
  })

  it('lets only one of two simultaneous uploads of the same name through', async () => {
    const outcomes = await Promise.allSettled([
      saveUploadedSong({ folderPath: album, fileName: 'song.mp3', body: bodyOf('first') }),
      saveUploadedSong({ folderPath: album, fileName: 'song.mp3', body: bodyOf('second') })
    ])

    const rejected = outcomes.filter(outcome => outcome.status === 'rejected')
    expect(outcomes.filter(outcome => outcome.status === 'fulfilled')).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(rejected[0].reason).toMatchObject({ code: 'conflict' })
    await expectNoPartials()
  })

  it.each([
    ['cover.jpg', 'unsupportedType'],
    ['notes.txt', 'unsupportedType'],
    ['', 'invalidName'],
    ['.hidden.mp3', 'invalidName'],
    ['../escape.mp3', 'invalidName'],
    ['sub/song.mp3', 'invalidName'],
    ['sub\\song.mp3', 'invalidName'],
    [`${'a'.repeat(260)}.mp3`, 'invalidName']
  ])('rejects the file name %j as %s', async (fileName, code) => {
    await expect(saveUploadedSong({ folderPath: album, fileName, body: bodyOf('audio') })).rejects.toMatchObject({
      code
    })
    expect(await fs.readdir(album)).toEqual([])
    expect(await exists(path.join(musicRoot, 'escape.mp3'))).toBe(false)
  })

  it('rejects a folder outside the library, a missing one and an excluded one', async () => {
    const upload = (folderPath: string) => saveUploadedSong({ folderPath, fileName: 'song.mp3', body: bodyOf('audio') })

    await expect(upload(os.tmpdir())).rejects.toMatchObject({ code: 'outsideLibrary' })
    await expect(upload(path.join(album, '..', '..'))).rejects.toMatchObject({ code: 'outsideLibrary' })
    await expect(upload(path.join(musicRoot, 'Nope'))).rejects.toMatchObject({ code: 'folderNotFound' })

    await fs.mkdir(path.join(musicRoot, '__tagr_trash__'))
    await expect(upload(path.join(musicRoot, '__tagr_trash__'))).rejects.toMatchObject({ code: 'outsideLibrary' })
  })

  it('turns away a file announced as larger than the limit without reading it', async () => {
    vi.stubEnv('UPLOAD_MAX_FILE_SIZE_MB', '1')
    const body = bodyOf('audio')

    await expect(
      saveUploadedSong({ folderPath: album, fileName: 'song.mp3', body, declaredSize: 2 * 1024 * 1024 })
    ).rejects.toMatchObject({ code: 'tooLarge' })

    expect(body.locked).toBe(false)
    expect(await fs.readdir(album)).toEqual([])
  })

  it('stops a file that outgrows the limit while it is being received', async () => {
    vi.stubEnv('UPLOAD_MAX_FILE_SIZE_MB', '1')

    await expect(
      saveUploadedSong({ folderPath: album, fileName: 'song.mp3', body: bodyOf(new Uint8Array(1024 * 1024 + 1)) })
    ).rejects.toMatchObject({ code: 'tooLarge' })

    expect(await fs.readdir(album)).toEqual([])
    await expectNoPartials()
  })

  it('rejects an empty upload', async () => {
    await expect(saveUploadedSong({ folderPath: album, fileName: 'song.mp3', body: bodyOf('') })).rejects.toMatchObject(
      { code: 'unreadable' }
    )
    await expect(saveUploadedSong({ folderPath: album, fileName: 'song.mp3', body: null })).rejects.toMatchObject({
      code: 'unreadable'
    })
    expect(await fs.readdir(album)).toEqual([])
    await expectNoPartials()
  })

  it('removes a file that has an audio extension but no audio in it', async () => {
    readAudioMetadata.mockResolvedValue({ duration: null, bitrate: null, sampleRate: null, codec: null })

    await expect(
      saveUploadedSong({ folderPath: album, fileName: 'song.mp3', body: bodyOf('just text') })
    ).rejects.toMatchObject({ code: 'unreadable' })

    expect(await fs.readdir(album)).toEqual([])
    expect(saveScannedSong).not.toHaveBeenCalled()
  })

  it('removes a file the tag reader cannot open', async () => {
    readAudioMetadata.mockRejectedValue(new Error('not audio'))

    await expect(
      saveUploadedSong({ folderPath: album, fileName: 'song.mp3', body: bodyOf('not audio') })
    ).rejects.toMatchObject({ code: 'unreadable' })

    expect(await fs.readdir(album)).toEqual([])
  })

  it('removes the file when it cannot be saved to the database', async () => {
    saveScannedSong.mockRejectedValue(new Error('database is locked'))

    await expect(saveUploadedSong({ folderPath: album, fileName: 'song.mp3', body: bodyOf('audio') })).rejects.toThrow(
      'database is locked'
    )
    expect(await fs.readdir(album)).toEqual([])
  })

  it('leaves nothing behind when the upload is cancelled half way', async () => {
    const controller = new AbortController()
    const body = new ReadableStream<Uint8Array>({
      start(streamController) {
        streamController.enqueue(new TextEncoder().encode('half'))
        // Never closed: the rest of the file is still on its way when the client gives up
      }
    })

    const upload = saveUploadedSong({ folderPath: album, fileName: 'song.mp3', body, signal: controller.signal })
    setTimeout(() => controller.abort(), 20)

    await expect(upload).rejects.toMatchObject({ code: 'aborted' })
    expect(await fs.readdir(album)).toEqual([])
    await expectNoPartials()
  })
})

describe('removeStalePartialUploads', () => {
  beforeEach(async () => {
    musicRoot = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'tagr-uploads-')))
    await fs.mkdir(partialDir())
  })

  afterEach(async () => {
    await fs.rm(musicRoot, { recursive: true, force: true })
  })

  it('removes partial files older than a day and keeps the ones still being written', async () => {
    const stale = path.join(partialDir(), 'stale.part')
    const fresh = path.join(partialDir(), 'fresh.part')
    await fs.writeFile(stale, 'x')
    await fs.writeFile(fresh, 'x')
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
    await fs.utimes(stale, twoDaysAgo, twoDaysAgo)

    expect(await removeStalePartialUploads()).toBe(1)
    expect(await fs.readdir(partialDir())).toEqual(['fresh.part'])
  })

  it('removes the folder once nothing is left in it', async () => {
    const stale = path.join(partialDir(), 'stale.part')
    await fs.writeFile(stale, 'x')
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
    await fs.utimes(stale, twoDaysAgo, twoDaysAgo)

    await removeStalePartialUploads()
    expect(await exists(partialDir())).toBe(false)
  })

  it('does nothing when there is no uploads folder', async () => {
    await fs.rmdir(partialDir())
    expect(await removeStalePartialUploads()).toBe(0)
  })
})

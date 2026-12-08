import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveLibraryFolder, resolveLibraryPath } from './library-paths'

describe('resolveLibraryPath', () => {
  beforeEach(() => {
    vi.stubEnv('MUSIC_FOLDERS', '/music,/music/nested/root,/other')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('accepts a music folder itself and anything below it', () => {
    expect(resolveLibraryPath('/music')).toEqual({ path: '/music', root: '/music' })
    expect(resolveLibraryPath('/other/Artist/Album')).toEqual({ path: '/other/Artist/Album', root: '/other' })
  })

  it('picks the deepest root when roots are nested', () => {
    expect(resolveLibraryPath('/music/nested/root/Album')?.root).toBe('/music/nested/root')
  })

  it('normalises the path', () => {
    expect(resolveLibraryPath('/music/Artist/../Other/')?.path).toBe('/music/Other')
  })

  it('rejects paths outside the music folders', () => {
    expect(resolveLibraryPath('/etc')).toBeNull()
    expect(resolveLibraryPath('/')).toBeNull()
    expect(resolveLibraryPath('')).toBeNull()
    expect(resolveLibraryPath('/music/../etc/passwd')).toBeNull()
    // A sibling that merely shares the prefix
    expect(resolveLibraryPath('/music-private')).toBeNull()
    expect(resolveLibraryPath('/music/a\0b')).toBeNull()
  })

  it('rejects excluded folders anywhere on the way down', () => {
    expect(resolveLibraryPath('/music/__tagr_trash__')).toBeNull()
    expect(resolveLibraryPath('/music/__tagr_trash__/Artist')).toBeNull()
    expect(resolveLibraryPath('/music/__tagr_uploads__')).toBeNull()
    expect(resolveLibraryPath('/music/Artist/.hidden/Album')).toBeNull()
  })
})

describe('resolveLibraryFolder', () => {
  let root: string

  beforeEach(async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'tagr-library-')))
    vi.stubEnv('MUSIC_FOLDERS', root)
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await fs.rm(root, { recursive: true, force: true })
  })

  it('accepts an existing folder', async () => {
    await fs.mkdir(path.join(root, 'Album'))
    expect(await resolveLibraryFolder(path.join(root, 'Album'))).toEqual({
      ok: true,
      path: path.join(root, 'Album'),
      root
    })
  })

  it('reports a missing folder or a file as not found', async () => {
    await fs.writeFile(path.join(root, 'song.mp3'), '')
    expect(await resolveLibraryFolder(path.join(root, 'Nope'))).toEqual({ ok: false, code: 'folderNotFound' })
    expect(await resolveLibraryFolder(path.join(root, 'song.mp3'))).toEqual({ ok: false, code: 'folderNotFound' })
  })

  it('reports a folder outside the library before touching the disk', async () => {
    expect(await resolveLibraryFolder(os.tmpdir())).toEqual({ ok: false, code: 'outsideLibrary' })
  })
})

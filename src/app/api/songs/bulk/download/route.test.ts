import { mkdtemp, rm, writeFile } from 'fs/promises'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from './route'

const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  resolve: vi.fn(),
  files: vi.fn()
}))
vi.mock('@/lib/api/auth-guard', () => ({ requireRole: mocks.guard }))
vi.mock('@/features/metadata/bulk-resolver.service', () => ({
  BulkResolveError: class BulkResolveError extends Error {
    constructor(
      message: string,
      public status: number
    ) {
      super(message)
    }
  },
  resolveBulkTargetIds: mocks.resolve
}))
vi.mock('@/features/songs/songs.repository', () => ({ findSongFiles: mocks.files }))

let dir: string
beforeEach(async () => {
  vi.resetAllMocks()
  dir = await mkdtemp(path.join(os.tmpdir(), 'tagr-download-test-'))
  mocks.guard.mockResolvedValue({ authorized: true, session: { user: { id: 'user' } } })
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

function request(target: unknown) {
  const form = new FormData()
  form.set('target', JSON.stringify(target))
  return new Request('http://localhost/api/songs/bulk/download', { method: 'POST', body: form })
}

describe('bulk download', () => {
  it('streams a ZIP containing all selected files, including duplicate names', async () => {
    const first = path.join(dir, 'first')
    const second = path.join(dir, 'second')
    await writeFile(first, 'first track')
    await writeFile(second, 'second track')
    mocks.resolve.mockResolvedValue([1, 2])
    mocks.files.mockResolvedValue([
      { id: 1, filePath: first, fileName: 'track.mp3' },
      { id: 2, filePath: second, fileName: 'track.mp3' }
    ])
    const response = await POST(request({ mode: 'ids', songIds: [1, 2] }))
    const zip = Buffer.from(await response.arrayBuffer())
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/zip')
    expect(zip.subarray(0, 4).toString('hex')).toBe('504b0304')
    expect(zip.includes(Buffer.from('1-track.mp3'))).toBe(true)
    expect(zip.includes(Buffer.from('2-track.mp3'))).toBe(true)
    expect(zip.includes(Buffer.from('first track'))).toBe(true)
    expect(zip.includes(Buffer.from('second track'))).toBe(true)
  })

  it('rejects malformed or trash targets before resolving them', async () => {
    const response = await POST(request({ mode: 'all-in-context', context: { type: 'trash' } }))
    expect(response.status).toBe(400)
    expect(mocks.resolve).not.toHaveBeenCalled()
  })

  it('rejects missing tracks instead of creating an incomplete archive', async () => {
    mocks.resolve.mockResolvedValue([1, 2])
    mocks.files.mockResolvedValue([{ id: 1, filePath: '/missing', fileName: 'track.mp3' }])
    expect((await POST(request({ mode: 'ids', songIds: [1, 2] }))).status).toBe(404)
  })

  it('fails the stream if a later file cannot be read', async () => {
    const first = path.join(dir, 'first')
    await writeFile(first, 'first track')
    mocks.resolve.mockResolvedValue([1, 2])
    mocks.files.mockResolvedValue([
      { id: 1, filePath: first, fileName: 'first.mp3' },
      { id: 2, filePath: path.join(dir, 'missing'), fileName: 'missing.mp3' }
    ])
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const response = await POST(request({ mode: 'ids', songIds: [1, 2] }))
      expect(response.status).toBe(200)
      await expect(response.arrayBuffer()).rejects.toThrow()
      expect(log).toHaveBeenCalled()
    } finally {
      log.mockRestore()
    }
  })

  it('requires an authenticated listener', async () => {
    mocks.guard.mockResolvedValue({ authorized: false, response: new Response(null, { status: 401 }) })
    expect((await POST(request({ mode: 'ids', songIds: [1] }))).status).toBe(401)
    expect(mocks.resolve).not.toHaveBeenCalled()
  })
})

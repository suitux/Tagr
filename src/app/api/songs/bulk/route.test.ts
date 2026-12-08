import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PATCH } from './route'

const mocks = vi.hoisted(() => ({ guard: vi.fn(), resolve: vi.fn(), save: vi.fn(), analyze: vi.fn() }))
vi.mock('@/lib/api/auth-guard', () => ({ requireRole: mocks.guard }))
vi.mock('@/features/metadata/bulk-resolver.service', () => ({
  BulkResolveError: class extends Error {},
  resolveBulkTargetIds: mocks.resolve
}))
vi.mock('@/features/metadata/save-analysis.service', () => ({ saveAnalyzedMetadata: mocks.save }))
vi.mock('@/features/history/history.service', () => ({ recordChanges: vi.fn(), recordCustomMetadataChanges: vi.fn() }))
vi.mock('@/features/metadata/metadata-scan.service', () => ({
  rescanSongFileAndSaveIntoDb: vi.fn(),
  analyzeSongFileAndSaveIntoDb: mocks.analyze
}))
vi.mock('@/features/metadata/metadata-write.service', () => ({ writeMetadataToFile: vi.fn() }))
vi.mock('@/features/songs/songs.repository', () => ({ findSongWithMetadata: vi.fn() }))

const target = { mode: 'ids', songIds: [1, 2, 3] }
const request = (body: unknown) =>
  new Request('http://localhost/api/songs/bulk', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })

describe('explicit bulk analysis', () => {
  it('requires tagger permissions', async () => {
    mocks.guard.mockResolvedValue({ authorized: false, response: new Response(null, { status: 403 }) })
    expect((await PATCH(request({ target, analyze: true }))).status).toBe(403)
    expect(mocks.guard).toHaveBeenCalledWith('tagger')
    expect(mocks.resolve).not.toHaveBeenCalled()
  })

  it.each([
    { target, analyze: false },
    { target, analyze: true, metadata: { title: 'Other' } },
    { target, analyze: true, saveAnalysis: { bpm: true, key: true } },
    { target: { mode: 'all-in-context', context: { type: 'trash' } }, analyze: true }
  ])('rejects invalid analysis requests %j', async body => {
    expect((await PATCH(request(body))).status).toBe(400)
    expect(mocks.resolve).not.toHaveBeenCalled()
  })

  it('streams progress and per-track failures without aborting the selection', async () => {
    mocks.analyze
      .mockResolvedValueOnce({ id: 1 })
      .mockRejectedValueOnce(new Error('ffmpeg failed'))
      .mockResolvedValueOnce({ id: 3 })
    const response = await PATCH(request({ target, analyze: true }))
    const events = (await response.text())
      .trim()
      .split('\n')
      .map(line => JSON.parse(line))
    expect(events).toEqual([
      { type: 'start', total: 3 },
      { type: 'result', index: 0, result: { songId: 1, ok: true, song: { id: 1 } } },
      { type: 'result', index: 1, result: { songId: 2, ok: false, error: 'ffmpeg failed' } },
      { type: 'result', index: 2, result: { songId: 3, ok: true, song: { id: 3 } } },
      { type: 'done', resolvedCount: 3 }
    ])
    expect(mocks.analyze).toHaveBeenCalledTimes(3)
  })
})

beforeEach(() => {
  vi.resetAllMocks()
  mocks.guard.mockResolvedValue({ authorized: true, session: { user: { id: 'user', name: 'User' } } })
  mocks.resolve.mockResolvedValue([1, 2, 3])
})

describe('saving analysis through the bulk API', () => {
  it('requires tagger permissions before resolving any files', async () => {
    mocks.guard.mockResolvedValue({ authorized: false, response: new Response(null, { status: 403 }) })
    expect((await PATCH(request({ target, saveAnalysis: { bpm: true, key: true } }))).status).toBe(403)
    expect(mocks.guard).toHaveBeenCalledWith('tagger')
    expect(mocks.resolve).not.toHaveBeenCalled()
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it.each([{ bpm: false, key: false }, { bpm: 'yes', key: true }, null, { bpm: true }])(
    'rejects invalid field selection %j',
    async saveAnalysis => {
      expect((await PATCH(request({ target, saveAnalysis }))).status).toBe(400)
      expect(mocks.resolve).not.toHaveBeenCalled()
    }
  )

  it('rejects mixing analysis with arbitrary edits', async () => {
    expect(
      (await PATCH(request({ target, saveAnalysis: { bpm: true, key: true }, metadata: { title: 'Other' } }))).status
    ).toBe(400)
  })

  it('streams saved, skipped, and failed tracks and continues after errors', async () => {
    mocks.save
      .mockResolvedValueOnce({ song: { id: 1 }, saved: true })
      .mockRejectedValueOnce(new Error('Permission denied'))
      .mockResolvedValueOnce({ song: { id: 3 }, saved: false })
    const response = await PATCH(request({ target, saveAnalysis: { bpm: true, key: false } }))
    const events = (await response.text())
      .trim()
      .split('\n')
      .map(line => JSON.parse(line))
    expect(events).toEqual([
      { type: 'start', total: 3 },
      { type: 'result', index: 0, result: { songId: 1, ok: true, song: { id: 1 }, saved: true } },
      { type: 'result', index: 1, result: { songId: 2, ok: false, error: 'Permission denied' } },
      { type: 'result', index: 2, result: { songId: 3, ok: true, song: { id: 3 }, saved: false } },
      { type: 'done', resolvedCount: 3 }
    ])
    expect(mocks.resolve).toHaveBeenCalledWith(target, { userId: 'user' })
    expect(mocks.save).toHaveBeenCalledWith(1, { bpm: true, key: false }, 'User')
  })
})

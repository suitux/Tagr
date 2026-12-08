import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from './route'

const mocks = vi.hoisted(() => ({
  entry: vi.fn(),
  song: vi.fn(),
  write: vi.fn(),
  rescan: vi.fn(),
  changes: vi.fn()
}))

vi.mock('@/lib/api/auth-guard', () => ({
  requireRole: async () => ({ authorized: true, session: { user: { name: 'user' } } })
}))
vi.mock('@/features/history/history.repository', () => ({ findHistoryEntryById: mocks.entry }))
vi.mock('@/features/songs/songs.repository', () => ({ findSongWithMetadata: mocks.song }))
vi.mock('@/features/metadata/metadata-write.service', () => ({
  writeMetadataToFile: mocks.write,
  writePictureToFile: vi.fn()
}))
vi.mock('@/features/metadata/metadata-scan.service', () => ({ rescanSongFileAndSaveIntoDb: mocks.rescan }))
vi.mock('@/features/history/history.service', () => ({
  recordChanges: mocks.changes,
  recordCustomMetadataChanges: vi.fn(),
  recordPictureChange: vi.fn(),
  deserialize: (_field: string, value: string | null) => value,
  deserializePicture: vi.fn()
}))

beforeEach(() => {
  vi.resetAllMocks()
  mocks.song.mockResolvedValue({ id: 1, filePath: '/music/song.mp3', metadata: [] })
  mocks.rescan.mockResolvedValue({ id: 1 })
})

describe('reverting analysis fields', () => {
  it.each([
    ['bpm', { clearBpm: true, clearMusicalKey: false }],
    ['musicalKey', { clearBpm: false, clearMusicalKey: true }]
  ])('does not restore an estimate after reverting %s to null', async (field, options) => {
    mocks.entry.mockResolvedValue({ songId: 1, field, oldValue: null })
    const response = await POST(new Request('http://localhost'), {
      params: Promise.resolve({ id: '1', historyId: '2' })
    })
    expect(response.status).toBe(200)
    expect(mocks.write).toHaveBeenCalledWith('/music/song.mp3', { [field]: null })
    expect(mocks.rescan).toHaveBeenCalledWith(1, options)
  })
})

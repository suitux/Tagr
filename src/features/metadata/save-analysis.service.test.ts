import { beforeEach, describe, expect, it, vi } from 'vitest'
import { saveAnalyzedMetadata } from './save-analysis.service'

const mocks = vi.hoisted(() => ({
  find: vi.fn(),
  read: vi.fn(),
  write: vi.fn(),
  rescan: vi.fn(),
  history: vi.fn(),
  customHistory: vi.fn()
}))
vi.mock('audiotagr', () => ({ readAudioMetadata: mocks.read }))
vi.mock('@/features/songs/songs.repository', () => ({ findSongWithMetadata: mocks.find }))
vi.mock('@/features/metadata/metadata-write.service', () => ({ writeMetadataToFile: mocks.write }))
vi.mock('@/features/metadata/metadata-scan.service', () => ({ rescanSongFileAndSaveIntoDb: mocks.rescan }))
vi.mock('@/features/history/history.service', () => ({
  recordChanges: mocks.history,
  recordCustomMetadataChanges: mocks.customHistory
}))

const song = {
  id: 1,
  filePath: '/music/song.mp3',
  fileSize: 100,
  modifiedAt: new Date(1000),
  bpm: 128,
  bpmSource: 'analysis',
  musicalKey: 'C major',
  musicalKeySource: 'analysis',
  metadata: []
}
const fresh = { fileSize: 100, modifiedAt: new Date(1000), bpm: null, customTags: [] }

beforeEach(() => {
  vi.resetAllMocks()
  mocks.find.mockResolvedValue(song)
  mocks.read.mockResolvedValueOnce(fresh).mockResolvedValue({
    ...fresh,
    bpm: 128,
    customTags: [{ key: 'vorbis:INITIALKEY', value: 'C major' }]
  })
  mocks.rescan.mockResolvedValue({ ...song, bpmSource: 'tag', musicalKeySource: 'tag' })
})

describe('saving analyzed metadata', () => {
  it('writes and verifies both estimates and returns rescanned tag sources', async () => {
    const result = await saveAnalyzedMetadata(1, { bpm: true, key: true }, 'user')
    expect(mocks.write).toHaveBeenCalledWith(song.filePath, {
      bpm: 128,
      customMetadata: [{ key: 'INITIALKEY', value: 'C major' }]
    })
    expect(result).toMatchObject({ saved: true, song: { bpmSource: 'tag', musicalKeySource: 'tag' } })
    expect(mocks.history).toHaveBeenCalledWith(expect.objectContaining({ bpm: null }), { bpm: 128 }, 'user')
    expect(mocks.customHistory).toHaveBeenCalledOnce()
  })

  it.each([
    [{ bpm: true, key: false }, { bpm: 128 }],
    [{ bpm: false, key: true }, { customMetadata: [{ key: 'INITIALKEY', value: 'C major' }] }]
  ])('only writes selected fields %j', async (fields, patch) => {
    await saveAnalyzedMetadata(1, fields)
    expect(mocks.write).toHaveBeenCalledWith(song.filePath, patch)
  })

  it('never overwrites existing file tags', async () => {
    mocks.read.mockReset().mockResolvedValue({ ...fresh, bpm: 90, customTags: [{ key: 'ID3:TKEY', value: 'Am' }] })
    expect(await saveAnalyzedMetadata(1, { bpm: true, key: true })).toMatchObject({ saved: false })
    expect(mocks.write).not.toHaveBeenCalled()
  })

  it('does not save database values sourced from tags or absent estimates', async () => {
    mocks.find.mockResolvedValue({ ...song, bpmSource: 'tag', musicalKey: null })
    expect(await saveAnalyzedMetadata(1, { bpm: true, key: true })).toMatchObject({ saved: false })
    expect(mocks.write).not.toHaveBeenCalled()
  })

  it('rejects changed files before writing', async () => {
    mocks.read.mockReset().mockResolvedValue({ ...fresh, modifiedAt: new Date(2000) })
    await expect(saveAnalyzedMetadata(1, { bpm: true, key: true })).rejects.toThrow('File changed')
    expect(mocks.write).not.toHaveBeenCalled()
  })

  it('reports write and verification failures instead of claiming success', async () => {
    mocks.write.mockRejectedValueOnce(new Error('Permission denied'))
    await expect(saveAnalyzedMetadata(1, { bpm: true, key: true })).rejects.toThrow('Permission denied')
    expect(mocks.rescan).not.toHaveBeenCalled()
    mocks.read.mockReset().mockResolvedValue(fresh)
    await expect(saveAnalyzedMetadata(1, { bpm: true, key: true })).rejects.toThrow('did not retain')
    expect(mocks.rescan).not.toHaveBeenCalled()
  })

  it('rejects missing and trashed songs', async () => {
    mocks.find.mockResolvedValue(null)
    await expect(saveAnalyzedMetadata(1, { bpm: true, key: true })).rejects.toThrow('Song not found')
    expect(mocks.write).not.toHaveBeenCalled()
  })
})

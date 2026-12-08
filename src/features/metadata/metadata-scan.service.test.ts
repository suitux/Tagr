import type { AudioFileMetadata, ScanItem } from 'audiotagr'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  analyzeSongFileAndSaveIntoDb,
  rescanSongFileAndSaveIntoDb,
  scanFolderAndUpdateDatabase
} from './metadata-scan.service'

const { mockScanFolder, mockReadAudioMetadata, repo } = vi.hoisted(() => ({
  mockScanFolder: vi.fn(),
  mockReadAudioMetadata: vi.fn(),
  repo: {
    createScannedSong: vi.fn(),
    replaceScannedSongByFilePath: vi.fn(),
    findSongByFilePath: vi.fn(),
    findSongById: vi.fn(),
    getSongIdsAndPathsInTree: vi.fn(),
    getSongModifiedTimesInTree: vi.fn(),
    deleteSongById: vi.fn(),
    replaceScannedSongById: vi.fn()
  }
}))

const analyzeKey = vi.hoisted(() => vi.fn())
const analyzeTempo = vi.hoisted(() => vi.fn())
const bpmSettings = vi.hoisted(() => ({ range: { min: 50, max: 210 } }))
vi.mock('@/features/metadata/bpm-settings.service', () => ({
  getBpmRange: async () => bpmSettings.range
}))
vi.mock('@/features/metadata/musical-key.service', async importOriginal => {
  const actual = await importOriginal<typeof import('@/features/metadata/musical-key.service')>()
  return { ...actual, analyzeMusicalKey: analyzeKey, analyzeBpm: analyzeTempo }
})

vi.mock('audiotagr', () => ({
  scanFolder: (...args: unknown[]) => mockScanFolder(...args),
  readAudioMetadata: (...args: unknown[]) => mockReadAudioMetadata(...args)
}))

vi.mock('@/features/songs/songs.repository', () => repo)

function metadata(filePath: string): AudioFileMetadata {
  return {
    filePath,
    fileName: filePath.split('/').pop()!,
    folderPath: '/music',
    extension: 'mp3',
    fileSize: 1,
    createdAt: new Date(0),
    modifiedAt: new Date(0),
    title: 'Song',
    originalReleaseDate: '1998',
    customTags: [{ key: 'ID3v2.4:TXXX:MOOD', value: 'calm' }],
    pictures: []
  } as unknown as AudioFileMetadata
}

function song(filePath: string): ScanItem {
  return {
    kind: 'song',
    filePath,
    progress: { current: 1, total: 1, currentFile: filePath },
    metadata: metadata(filePath)
  }
}

function yields(...items: ScanItem[]) {
  mockScanFolder.mockImplementation(async function* () {
    for (const item of items) yield item
  })
}

describe('explicit audio analysis', () => {
  it('analyzes missing values using the configured range', async () => {
    repo.findSongById.mockResolvedValue({ id: 1, filePath: '/music/a.mp3' })
    mockReadAudioMetadata.mockResolvedValue(metadata('/music/a.mp3'))
    bpmSettings.range = { min: 120, max: 200 }
    await analyzeSongFileAndSaveIntoDb(1)
    expect(analyzeKey).toHaveBeenCalledWith('/music/a.mp3')
    expect(analyzeTempo).toHaveBeenCalledWith('/music/a.mp3', { min: 120, max: 200 })
    expect(repo.replaceScannedSongById).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        musicalKey: 'C major',
        musicalKeySource: 'analysis',
        bpm: 128,
        bpmSource: 'analysis',
        bpmAnalysisRange: '120-200'
      }),
      expect.anything(),
      undefined
    )
  })

  it('leaves existing key and BPM tags unchanged', async () => {
    repo.findSongById.mockResolvedValue({ id: 1, filePath: '/music/a.mp3' })
    const data = metadata('/music/a.mp3')
    data.customTags.push({ key: 'ID3:TKEY', value: 'F#m' })
    data.bpm = 120
    mockReadAudioMetadata.mockResolvedValue(data)
    await analyzeSongFileAndSaveIntoDb(1)
    expect(analyzeKey).not.toHaveBeenCalled()
    expect(analyzeTempo).not.toHaveBeenCalled()
    expect(repo.replaceScannedSongById.mock.calls[0][1]).toMatchObject({
      musicalKey: 'F#m',
      musicalKeySource: 'tag',
      bpm: 120,
      bpmSource: 'tag'
    })
  })

  it('reports analysis failures without replacing existing database values', async () => {
    repo.findSongById.mockResolvedValue({ id: 1, filePath: '/music/a.mp3', bpm: 100, bpmSource: 'analysis' })
    mockReadAudioMetadata.mockResolvedValue(metadata('/music/a.mp3'))
    analyzeTempo.mockRejectedValueOnce(new Error('ffmpeg failed'))
    await expect(analyzeSongFileAndSaveIntoDb(1)).rejects.toThrow('ffmpeg failed')
    expect(repo.replaceScannedSongById).not.toHaveBeenCalled()
  })

  it('does not save stale metadata when the file changes during analysis', async () => {
    repo.findSongById.mockResolvedValue({ id: 1, filePath: '/music/a.mp3' })
    mockReadAudioMetadata
      .mockResolvedValueOnce(metadata('/music/a.mp3'))
      .mockResolvedValueOnce({ ...metadata('/music/a.mp3'), modifiedAt: new Date(5000) })
    await expect(analyzeSongFileAndSaveIntoDb(1)).rejects.toThrow('changed during analysis')
    expect(repo.replaceScannedSongById).not.toHaveBeenCalled()
  })

  it('rejects tracks that are missing or in the trash', async () => {
    repo.findSongById.mockResolvedValue(null)
    await expect(analyzeSongFileAndSaveIntoDb(1)).rejects.toThrow('Song not found')
    expect(analyzeKey).not.toHaveBeenCalled()
  })
})

beforeEach(() => {
  vi.clearAllMocks()
  repo.findSongByFilePath.mockResolvedValue(null)
  repo.getSongIdsAndPathsInTree.mockResolvedValue([])
  repo.getSongModifiedTimesInTree.mockResolvedValue([])
  analyzeKey.mockResolvedValue('C major')
  analyzeTempo.mockResolvedValue(128)
  bpmSettings.range = { min: 50, max: 210 }
})

describe('persistence', () => {
  it('creates a song for a file that is not in the database yet', async () => {
    yields(song('/music/a.mp3'))

    const result = await scanFolderAndUpdateDatabase('/music')

    expect(result.addedFiles).toEqual(['/music/a.mp3'])
    const [songFields, customTags] = repo.createScannedSong.mock.calls[0]
    expect(songFields.title).toBe('Song')
    // Raw tag dates become real dates, and playback settings default to null.
    expect(songFields.originalReleaseDate).toEqual(new Date(1998, 0, 1))
    expect(songFields.volume).toBeNull()
    expect(customTags).toEqual([{ key: 'ID3v2.4:TXXX:MOOD', value: 'calm' }])
  })

  it('replaces a song that already exists', async () => {
    repo.findSongByFilePath.mockResolvedValue({ id: 7 })
    yields(song('/music/a.mp3'))

    const result = await scanFolderAndUpdateDatabase('/music')

    expect(result.updatedFiles).toEqual(['/music/a.mp3'])
    expect(repo.replaceScannedSongByFilePath).toHaveBeenCalledWith(
      '/music/a.mp3',
      7,
      expect.objectContaining({ title: 'Song' }),
      expect.anything(),
      undefined
    )
  })

  it('records database failures as scan errors without aborting', async () => {
    repo.createScannedSong.mockRejectedValueOnce(new Error('disk full'))
    yields(song('/music/a.mp3'), song('/music/b.mp3'))

    const result = await scanFolderAndUpdateDatabase('/music')

    expect(result.errors).toEqual([{ path: '/music/a.mp3', error: 'disk full' }])
    expect(result.addedFiles).toEqual(['/music/b.mp3'])
  })

  it('forwards read errors and skips from the scanner', async () => {
    yields(
      { kind: 'error', filePath: '/music/bad.mp3', progress: { current: 1, total: 2, currentFile: '' }, error: 'boom' },
      { kind: 'skipped', filePath: '/music/old.mp3', progress: { current: 2, total: 2, currentFile: '' } }
    )

    const result = await scanFolderAndUpdateDatabase('/music')

    expect(result.errors).toEqual([{ path: '/music/bad.mp3', error: 'boom' }])
    expect(result.skippedFiles).toEqual(['/music/old.mp3'])
    expect(repo.createScannedSong).not.toHaveBeenCalled()
  })
})

describe('orphan deletion', () => {
  it('deletes songs whose files are gone but keeps skipped ones', async () => {
    yields(song('/music/a.mp3'), {
      kind: 'skipped',
      filePath: '/music/b.mp3',
      progress: { current: 2, total: 2, currentFile: '' }
    })
    repo.getSongIdsAndPathsInTree.mockResolvedValue([
      { id: 1, filePath: '/music/a.mp3' },
      { id: 2, filePath: '/music/b.mp3' },
      { id: 3, filePath: '/music/gone.mp3' }
    ])

    const result = await scanFolderAndUpdateDatabase('/music')

    expect(repo.deleteSongById).toHaveBeenCalledExactlyOnceWith(3)
    expect(result.deletedFiles).toEqual(['/music/gone.mp3'])
  })
})

describe('quick mode', () => {
  it('skips files whose modification time still matches the database', async () => {
    yields()
    repo.getSongModifiedTimesInTree.mockResolvedValue([
      { filePath: '/music/a.mp3', modifiedAt: new Date(1000), musicalKeySource: 'analysis', bpmSource: 'analysis' }
    ])

    await scanFolderAndUpdateDatabase('/music', undefined, 'quick')

    const { shouldSkip } = mockScanFolder.mock.calls[0][1]
    expect(shouldSkip('/music/a.mp3', { mtime: new Date(1000) })).toBe(true)
    expect(shouldSkip('/music/a.mp3', { mtime: new Date(2000) })).toBe(false)
    expect(shouldSkip('/music/unknown.mp3', { mtime: new Date(1000) })).toBe(false)
  })

  describe('BPM analysis', () => {
    it('estimates BPM when metadata is missing', async () => {
      yields(song('/music/a.mp3'))
      await scanFolderAndUpdateDatabase('/music')
      expect(analyzeTempo).not.toHaveBeenCalled()
      expect(repo.createScannedSong.mock.calls[0][0]).toMatchObject({ bpm: null, bpmSource: null })
    })

    it('preserves tagged BPM and never analyzes it', async () => {
      const item = song('/music/a.mp3')
      if (item.kind !== 'song') throw new Error('Expected song')
      item.metadata.bpm = 174
      yields(item)
      await scanFolderAndUpdateDatabase('/music')
      expect(analyzeTempo).not.toHaveBeenCalled()
      expect(repo.createScannedSong.mock.calls[0][0]).toMatchObject({ bpm: 174, bpmSource: 'tag' })
    })

    it('reuses unchanged estimates and analyzes again after modification', async () => {
      repo.findSongByFilePath.mockResolvedValue({ id: 1, modifiedAt: new Date(0), bpm: 90, bpmSource: 'analysis' })
      yields(song('/music/a.mp3'))
      await scanFolderAndUpdateDatabase('/music')
      expect(analyzeTempo).not.toHaveBeenCalled()
      expect(repo.replaceScannedSongByFilePath.mock.calls[0][2]).toMatchObject({ bpm: 90, bpmSource: 'analysis' })
      repo.findSongByFilePath.mockResolvedValue({ id: 1, modifiedAt: new Date(1), bpm: 90, bpmSource: 'analysis' })
      await scanFolderAndUpdateDatabase('/music')
      expect(analyzeTempo).not.toHaveBeenCalled()
    })

    it('does not quick-skip existing songs without BPM analysis', async () => {
      repo.getSongModifiedTimesInTree.mockResolvedValue([
        { filePath: '/music/a.mp3', modifiedAt: new Date(0), musicalKeySource: 'analysis', bpmSource: null }
      ])
      yields()
      await scanFolderAndUpdateDatabase('/music', undefined, 'quick')
      expect(mockScanFolder.mock.calls[0][1].shouldSkip('/music/a.mp3', { mtime: new Date(0) })).toBe(true)
    })

    it('re-analyzes unchanged files when the configured range changes', async () => {
      bpmSettings.range = { min: 120, max: 200 }
      repo.getSongModifiedTimesInTree.mockResolvedValue([
        {
          filePath: '/music/a.mp3',
          modifiedAt: new Date(0),
          musicalKeySource: 'analysis',
          bpmSource: 'analysis',
          bpmAnalysisRange: null
        },
        {
          filePath: '/music/tagged.mp3',
          modifiedAt: new Date(0),
          musicalKeySource: 'tag',
          bpmSource: 'tag',
          bpmAnalysisRange: null
        }
      ])
      repo.findSongByFilePath.mockResolvedValue({
        id: 1,
        modifiedAt: new Date(0),
        bpm: 87,
        bpmSource: 'analysis',
        bpmAnalysisRange: null
      })
      analyzeTempo.mockResolvedValue(174)
      yields(song('/music/a.mp3'))
      await scanFolderAndUpdateDatabase('/music', undefined, 'quick')
      const { shouldSkip } = mockScanFolder.mock.calls[0][1]
      expect(shouldSkip('/music/a.mp3', { mtime: new Date(0) })).toBe(true)
      expect(shouldSkip('/music/tagged.mp3', { mtime: new Date(0) })).toBe(true)
      expect(analyzeTempo).not.toHaveBeenCalled()
    })

    it('re-analyzes a single unchanged track after the range changes', async () => {
      bpmSettings.range = { min: 120, max: 200 }
      repo.findSongById.mockResolvedValue({
        id: 1,
        filePath: '/music/a.mp3',
        modifiedAt: new Date(0),
        bpm: 87,
        bpmSource: 'analysis',
        bpmAnalysisRange: '50-210'
      })
      mockReadAudioMetadata.mockResolvedValue(metadata('/music/a.mp3'))
      analyzeTempo.mockResolvedValue(174)
      await rescanSongFileAndSaveIntoDb(1)
      expect(repo.replaceScannedSongById.mock.calls[0][1]).toMatchObject({ bpm: 87, bpmAnalysisRange: '50-210' })
    })

    it('reports BPM failures without losing the song or key', async () => {
      analyzeTempo.mockRejectedValue(new Error('tempo failed'))
      yields(song('/music/a.mp3'))
      const result = await scanFolderAndUpdateDatabase('/music')
      expect(result.addedFiles).toEqual(['/music/a.mp3'])
      expect(result.errors).toEqual([])
      expect(repo.createScannedSong.mock.calls[0][0]).toMatchObject({
        bpm: null,
        bpmSource: null,
        musicalKey: null
      })
    })

    it('tracks a completed analysis without a result for silent audio', async () => {
      analyzeTempo.mockResolvedValue(null)
      yields(song('/music/a.mp3'))
      await scanFolderAndUpdateDatabase('/music')
      expect(repo.createScannedSong.mock.calls[0][0]).toMatchObject({ bpm: null, bpmSource: null })
    })
  })

  describe('musical key', () => {
    it('prefers a file tag over analysis', async () => {
      const item = song('/music/a.mp3')
      if (item.kind !== 'song') throw new Error('Expected song')
      item.metadata.customTags.push({ key: 'ID3v2.4:TKEY', value: 'F#m' })
      yields(item)
      await scanFolderAndUpdateDatabase('/music')
      expect(analyzeKey).not.toHaveBeenCalled()
      expect(repo.createScannedSong.mock.calls[0][0]).toEqual(
        expect.objectContaining({ musicalKey: 'F#m', musicalKeySource: 'tag' })
      )
    })

    it('analyzes missing tags and reuses an unchanged analysis', async () => {
      yields(song('/music/a.mp3'))
      await scanFolderAndUpdateDatabase('/music')
      expect(analyzeKey).not.toHaveBeenCalled()
      expect(repo.createScannedSong.mock.calls[0][0]).toEqual(
        expect.objectContaining({ musicalKey: null, musicalKeySource: null })
      )
      vi.clearAllMocks()
      repo.findSongByFilePath.mockResolvedValue({
        id: 1,
        modifiedAt: new Date(0),
        musicalKey: 'A minor',
        musicalKeySource: 'analysis'
      })
      yields(song('/music/a.mp3'))
      await scanFolderAndUpdateDatabase('/music')
      expect(analyzeKey).not.toHaveBeenCalled()
      expect(repo.replaceScannedSongByFilePath.mock.calls[0][2]).toEqual(
        expect.objectContaining({ musicalKey: 'A minor', musicalKeySource: 'analysis' })
      )
    })

    it('preserves the scanned song and reports analysis failures', async () => {
      analyzeKey.mockRejectedValue(new Error('ffmpeg unavailable'))
      yields(song('/music/a.mp3'))
      const result = await scanFolderAndUpdateDatabase('/music')
      expect(result.addedFiles).toEqual(['/music/a.mp3'])
      expect(result.errors).toEqual([])
      expect(repo.createScannedSong.mock.calls[0][0]).toEqual(
        expect.objectContaining({ musicalKey: null, musicalKeySource: null })
      )
    })

    it('does not quick-skip songs awaiting key analysis', async () => {
      repo.getSongModifiedTimesInTree.mockResolvedValue([
        { filePath: '/music/a.mp3', modifiedAt: new Date(1000), musicalKeySource: null }
      ])
      yields()
      await scanFolderAndUpdateDatabase('/music', undefined, 'quick')
      expect(mockScanFolder.mock.calls[0][1].shouldSkip('/music/a.mp3', { mtime: new Date(1000) })).toBe(true)
    })

    it('uses the same tag priority when a single song is rescanned', async () => {
      repo.findSongById.mockResolvedValue({ id: 1, filePath: '/music/a.mp3' })
      const data = metadata('/music/a.mp3')
      data.customTags.push({ key: 'vorbis:INITIALKEY', value: 'G minor' })
      mockReadAudioMetadata.mockResolvedValue(data)
      await rescanSongFileAndSaveIntoDb(1)
      expect(analyzeKey).not.toHaveBeenCalled()
      expect(repo.replaceScannedSongById.mock.calls[0][1]).toEqual(
        expect.objectContaining({ musicalKey: 'G minor', musicalKeySource: 'tag' })
      )
    })
  })

  it('does not fetch modification times in full mode', async () => {
    yields()

    await scanFolderAndUpdateDatabase('/music', undefined, 'full')

    expect(repo.getSongModifiedTimesInTree).not.toHaveBeenCalled()
    expect(mockScanFolder.mock.calls[0][1].shouldSkip).toBeUndefined()
  })
})

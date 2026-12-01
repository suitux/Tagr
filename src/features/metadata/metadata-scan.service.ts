import { readAudioMetadata, scanFolder, type ScanOptions, type ScanProgress } from 'audiotagr'
import type { ScanResult, SongCreateInput } from '@/features/metadata/domain'
import { bpmRangeKey, DEFAULT_BPM_RANGE, type BpmRange } from '@/features/metadata/bpm-range'
import { getBpmRange } from '@/features/metadata/bpm-settings.service'
import { analyzeBpm, analyzeMusicalKey, readTaggedKey } from '@/features/metadata/musical-key.service'
import { toSongCreateInput } from '@/features/metadata/song-create-input.adapter'
import { ScanMode } from '@/features/scan/domain'
import {
  createScannedSong,
  deleteSongById,
  findSongByFilePath,
  findSongById,
  getSongIdsAndPathsInTree,
  getSongModifiedTimesInTree,
  replaceScannedSongByFilePath,
  replaceScannedSongById
} from '@/features/songs/songs.repository'
import { isExcludedFolder } from '@/features/songs/song-file-helpers'
import type { Song } from '@/generated/prisma/client'

function emptyResult(): ScanResult {
  return {
    addedFiles: [],
    updatedFiles: [],
    deletedFiles: [],
    skippedFiles: [],
    errors: []
  }
}

/**
 * In quick mode, unchanged files with key and BPM results are left alone.
 * The mtimes are fetched once per folder rather than per file.
 */
function matchesBpmRange(stored: string | null | undefined, range: BpmRange): boolean {
  return (stored ?? bpmRangeKey(DEFAULT_BPM_RANGE)) === bpmRangeKey(range)
}

async function buildSkipCheck(folderPath: string, range: BpmRange): Promise<ScanOptions['shouldSkip']> {
  const existingSongs = await getSongModifiedTimesInTree(folderPath)
  const modifiedTimes = new Map(existingSongs.map(song => [song.filePath, song]))

  return (filePath, stats) => {
    const existing = modifiedTimes.get(filePath)
    return !!existing?.musicalKeySource && !!existing.bpmSource &&
      (existing.bpmSource !== 'analysis' || matchesBpmRange(existing.bpmAnalysisRange, range)) &&
      existing.modifiedAt?.getTime() === stats.mtime.getTime()
  }
}

async function populateBpm(
  songData: SongCreateInput,
  existing: Pick<Song, 'modifiedAt' | 'bpm' | 'bpmSource' | 'bpmAnalysisRange'> | null,
  range: BpmRange,
  onAnalysisError: (error: Error) => void
) {
  if (typeof songData.bpm === 'number' && Number.isFinite(songData.bpm) && songData.bpm > 0) {
    songData.bpmSource = 'tag'
  } else if (
    existing?.bpmSource === 'analysis' &&
    matchesBpmRange(existing.bpmAnalysisRange, range) &&
    existing.modifiedAt && songData.modifiedAt &&
    existing.modifiedAt.getTime() === songData.modifiedAt.getTime()
  ) {
    songData.bpm = existing.bpm
    songData.bpmSource = 'analysis'
    songData.bpmAnalysisRange = bpmRangeKey(range)
  } else {
    songData.bpm = null
    try {
      songData.bpm = await analyzeBpm(songData.filePath, range)
      songData.bpmSource = 'analysis'
      songData.bpmAnalysisRange = bpmRangeKey(range)
    } catch (error) {
      onAnalysisError(error instanceof Error ? error : new Error(String(error)))
    }
  }
}

async function populateMusicalKey(
  songData: SongCreateInput,
  existing: Pick<Song, 'modifiedAt' | 'musicalKey' | 'musicalKeySource'> | null,
  onAnalysisError: (error: Error) => void
) {
  const taggedKey = readTaggedKey(songData.metadata ?? [])
  if (taggedKey) {
    songData.musicalKey = taggedKey
    songData.musicalKeySource = 'tag'
  } else if (
    existing?.musicalKeySource === 'analysis' &&
    existing.modifiedAt &&
    songData.modifiedAt &&
    existing.modifiedAt.getTime() === songData.modifiedAt.getTime()
  ) {
    songData.musicalKey = existing.musicalKey
    songData.musicalKeySource = 'analysis'
  } else {
    try {
      songData.musicalKey = await analyzeMusicalKey(songData.filePath)
      songData.musicalKeySource = 'analysis'
    } catch (error) {
      onAnalysisError(error instanceof Error ? error : new Error(String(error)))
    }
  }
}

/** Persist one scanned file, reporting whether it was new or replaced. */
async function saveScannedSong(
  songData: SongCreateInput,
  range: BpmRange,
  onAnalysisError: (error: Error) => void
): Promise<'added' | 'updated'> {
  const existing = await findSongByFilePath(songData.filePath)
  await populateMusicalKey(songData, existing, onAnalysisError)
  await populateBpm(songData, existing, range, error => onAnalysisError(new Error(`BPM: ${error.message}`)))
  const { metadata, pictures, ...songFields } = songData

  if (existing) {
    await replaceScannedSongByFilePath(songFields.filePath, existing.id, songFields, metadata, pictures)
    return 'updated'
  }

  await createScannedSong(songFields, metadata, pictures)
  return 'added'
}

/** Remove songs whose files are gone from disk. */
async function deleteOrphanedSongs(folderPath: string, scannedPaths: Set<string>, result: ScanResult) {
  const songsInDb = await getSongIdsAndPathsInTree(folderPath)

  for (const song of songsInDb) {
    if (scannedPaths.has(song.filePath)) continue

    try {
      await deleteSongById(song.id)
      result.deletedFiles.push(song.filePath)
    } catch (error) {
      result.errors.push({
        path: song.filePath,
        error: `Failed to delete: ${error instanceof Error ? error.message : 'Unknown error'}`
      })
    }
  }
}

export async function scanFolderAndUpdateDatabase(
  folderPath: string,
  onProgress?: (progress: ScanProgress) => void,
  mode: ScanMode = 'full'
): Promise<ScanResult> {
  const result = emptyResult()
  const scannedPaths = new Set<string>()
  const range = await getBpmRange()

  const shouldSkip = mode === 'quick' ? await buildSkipCheck(folderPath, range) : undefined

  for await (const item of scanFolder(folderPath, {
    shouldSkip,
    shouldSkipDirectory: (_dirPath, name) => isExcludedFolder(name)
  })) {
    onProgress?.(item.progress)
    scannedPaths.add(item.filePath)

    if (item.kind === 'skipped') {
      result.skippedFiles.push(item.filePath)
      continue
    }

    if (item.kind === 'error') {
      result.errors.push({ path: item.filePath, error: item.error })
      continue
    }

    try {
      const outcome = await saveScannedSong(toSongCreateInput(item.metadata), range, error => {
        console.error(`Audio analysis failed for ${item.filePath}:`, error)
        result.errors.push({ path: item.filePath, error: `Audio analysis failed: ${error.message}` })
      })
      if (outcome === 'added') {
        result.addedFiles.push(item.filePath)
      } else {
        result.updatedFiles.push(item.filePath)
      }
    } catch (error) {
      result.errors.push({
        path: item.filePath,
        error: error instanceof Error ? error.message : 'Unknown database error'
      })
    }
  }

  await deleteOrphanedSongs(folderPath, scannedPaths, result)

  return result
}

export async function scanAllFoldersAndUpdateDatabase(
  folders: string[],
  onProgress?: (progress: ScanProgress & { folder: string }) => void,
  mode: ScanMode = 'full'
): Promise<ScanResult> {
  const result = emptyResult()

  for (const folder of folders) {
    const folderResult = await scanFolderAndUpdateDatabase(
      folder,
      progress => onProgress?.({ ...progress, folder }),
      mode
    )

    result.addedFiles.push(...folderResult.addedFiles)
    result.updatedFiles.push(...folderResult.updatedFiles)
    result.deletedFiles.push(...folderResult.deletedFiles)
    result.skippedFiles.push(...folderResult.skippedFiles)
    result.errors.push(...folderResult.errors)
  }

  return result
}

/**
 * Re-read a single song's file and replace its database row.
 * @returns the updated song with its metadata and pictures
 */
export async function rescanSongFileAndSaveIntoDb(songId: number) {
  const existingSong = await findSongById(songId)

  if (!existingSong) {
    throw new Error('Song not found')
  }

  const songData = toSongCreateInput(await readAudioMetadata(existingSong.filePath))
  await populateMusicalKey(songData, existingSong, error => {
    console.error(`Key analysis failed for ${existingSong.filePath}:`, error)
  })
  await populateBpm(songData, existingSong, await getBpmRange(), error => {
    console.error(`BPM analysis failed for ${existingSong.filePath}:`, error)
  })
  const { metadata, pictures, ...songFields } = songData
  return replaceScannedSongById(songId, songFields, metadata, pictures)
}

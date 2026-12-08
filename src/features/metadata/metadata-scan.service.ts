import { readAudioMetadata, scanFolder, type ScanOptions, type ScanProgress } from 'audiotagr'
import { bpmRangeKey, type BpmRange } from '@/features/metadata/bpm-range'
import { getBpmRange } from '@/features/metadata/bpm-settings.service'
import type { ScanResult, SongCreateInput } from '@/features/metadata/domain'
import { analyzeBpm, analyzeMusicalKey, readTaggedKey } from '@/features/metadata/musical-key.service'
import { toSongCreateInput } from '@/features/metadata/song-create-input.adapter'
import { ScanMode } from '@/features/scan/domain'
import { isExcludedFolder } from '@/features/songs/song-file-helpers'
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
async function buildSkipCheck(folderPath: string, _range: BpmRange): Promise<ScanOptions['shouldSkip']> {
  const existingSongs = await getSongModifiedTimesInTree(folderPath)
  const modifiedTimes = new Map(existingSongs.map(song => [song.filePath, song]))

  return (filePath, stats) => {
    const existing = modifiedTimes.get(filePath)
    return existing?.modifiedAt?.getTime() === stats.mtime.getTime()
  }
}

async function populateBpmFromTags(
  songData: SongCreateInput,
  existing: Pick<Song, 'modifiedAt' | 'bpm' | 'bpmSource' | 'bpmAnalysisRange'> | null,
  clearAnalysis = false
) {
  if (typeof songData.bpm === 'number' && Number.isFinite(songData.bpm) && songData.bpm > 0) {
    songData.bpmSource = 'tag'
  } else if (!clearAnalysis && existing?.bpmSource === 'analysis' && typeof existing.bpm === 'number') {
    songData.bpm = existing.bpm
    songData.bpmSource = 'analysis'
    songData.bpmAnalysisRange = existing.bpmAnalysisRange
  } else {
    songData.bpm = null
    songData.bpmSource = null
    songData.bpmAnalysisRange = null
  }
}

async function populateMusicalKeyFromTags(
  songData: SongCreateInput,
  existing: Pick<Song, 'modifiedAt' | 'musicalKey' | 'musicalKeySource'> | null,
  clearAnalysis = false
) {
  const taggedKey = readTaggedKey(songData.metadata ?? [])
  if (taggedKey) {
    songData.musicalKey = taggedKey
    songData.musicalKeySource = 'tag'
  } else if (!clearAnalysis && existing?.musicalKeySource === 'analysis' && existing.musicalKey) {
    songData.musicalKey = existing.musicalKey
    songData.musicalKeySource = 'analysis'
  } else {
    songData.musicalKey = null
    songData.musicalKeySource = null
  }
}

/** Persist one scanned file, reporting whether it was new or replaced. */
async function saveScannedSong(songData: SongCreateInput, _range: BpmRange): Promise<'added' | 'updated'> {
  const existing = await findSongByFilePath(songData.filePath)
  await populateMusicalKeyFromTags(songData, existing)
  await populateBpmFromTags(songData, existing)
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
      const outcome = await saveScannedSong(toSongCreateInput(item.metadata), range)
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
export interface RescanSongOptions {
  clearBpm?: boolean
  clearMusicalKey?: boolean
}

export async function rescanSongFileAndSaveIntoDb(songId: number, options: RescanSongOptions = {}) {
  const existingSong = await findSongById(songId)

  if (!existingSong) {
    throw new Error('Song not found')
  }

  const songData = toSongCreateInput(await readAudioMetadata(existingSong.filePath))
  await populateMusicalKeyFromTags(songData, existingSong, options.clearMusicalKey)
  await populateBpmFromTags(songData, existingSong, options.clearBpm)
  const { metadata, pictures, ...songFields } = songData
  return replaceScannedSongById(songId, songFields, metadata, pictures)
}

/** Explicit, opt-in audio analysis for a single track. */
export async function analyzeSongFileAndSaveIntoDb(songId: number) {
  const existingSong = await findSongById(songId)
  if (!existingSong) throw new Error('Song not found')

  const songData = toSongCreateInput(await readAudioMetadata(existingSong.filePath))
  const taggedKey = readTaggedKey(songData.metadata ?? [])
  if (taggedKey) {
    songData.musicalKey = taggedKey
    songData.musicalKeySource = 'tag'
  } else {
    try {
      songData.musicalKey = await analyzeMusicalKey(songData.filePath)
      songData.musicalKeySource = songData.musicalKey ? 'analysis' : null
    } catch (error) {
      songData.musicalKey = existingSong.musicalKeySource === 'analysis' ? existingSong.musicalKey : null
      songData.musicalKeySource = songData.musicalKey ? 'analysis' : null
      console.error(`Key analysis failed for ${existingSong.filePath}:`, error)
    }
  }

  if (typeof songData.bpm === 'number' && songData.bpm > 0) {
    songData.bpmSource = 'tag'
  } else {
    const range = await getBpmRange()
    try {
      songData.bpm = await analyzeBpm(songData.filePath, range)
      songData.bpmSource = songData.bpm ? 'analysis' : null
      songData.bpmAnalysisRange = songData.bpm ? bpmRangeKey(range) : null
    } catch (error) {
      songData.bpm = existingSong.bpmSource === 'analysis' ? existingSong.bpm : null
      songData.bpmSource = songData.bpm ? 'analysis' : null
      songData.bpmAnalysisRange = existingSong.bpmAnalysisRange
      console.error(`BPM analysis failed for ${existingSong.filePath}:`, error)
    }
  }

  const { metadata, pictures, ...songFields } = songData
  return replaceScannedSongById(songId, songFields, metadata, pictures)
}

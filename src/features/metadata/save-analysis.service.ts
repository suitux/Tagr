import { readAudioMetadata } from 'audiotagr'
import { recordChanges, recordCustomMetadataChanges } from '@/features/history/history.service'
import type { AnalysisFields, SongMetadataUpdate } from '@/features/metadata/domain'
import { rescanSongFileAndSaveIntoDb } from '@/features/metadata/metadata-scan.service'
import { writeMetadataToFile } from '@/features/metadata/metadata-write.service'
import { readTaggedKey } from '@/features/metadata/musical-key.service'
import { findSongWithMetadata } from '@/features/songs/songs.repository'

export async function saveAnalyzedMetadata(songId: number, fields: AnalysisFields, changedBy?: string) {
  const song = await findSongWithMetadata(songId)
  if (!song) throw new Error('Song not found')
  const fresh = await readAudioMetadata(song.filePath)
  if (
    !song.modifiedAt ||
    fresh.modifiedAt?.getTime() !== song.modifiedAt.getTime() ||
    fresh.fileSize !== song.fileSize
  ) {
    throw new Error('File changed since analysis. Rescan the track before saving analysis results.')
  }

  const patch: SongMetadataUpdate = {}
  if (fields.bpm && song.bpmSource === 'analysis' && song.bpm && !(fresh.bpm && fresh.bpm > 0)) {
    patch.bpm = song.bpm
  }
  if (fields.key && song.musicalKeySource === 'analysis' && song.musicalKey && !readTaggedKey(fresh.customTags)) {
    patch.musicalKey = song.musicalKey
  }
  if (patch.bpm === undefined && patch.musicalKey === undefined) return { song, saved: false }

  await writeMetadataToFile(song.filePath, patch)
  const verified = await readAudioMetadata(song.filePath)
  if (
    (patch.bpm !== undefined && verified.bpm !== patch.bpm) ||
    (patch.musicalKey !== undefined && readTaggedKey(verified.customTags) !== song.musicalKey)
  ) {
    throw new Error(
      'The audio format did not retain all requested analysis tags. Rescan the track to check its current tags.'
    )
  }
  if (patch.bpm !== undefined) await recordChanges({ ...song, bpm: fresh.bpm }, { bpm: patch.bpm }, changedBy)
  if (patch.musicalKey !== undefined) {
    await recordCustomMetadataChanges(
      songId,
      song.metadata,
      [{ key: 'INITIALKEY', value: patch.musicalKey }],
      changedBy
    )
  }
  return { song: await rescanSongFileAndSaveIntoDb(songId), saved: true }
}

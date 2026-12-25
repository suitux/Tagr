import type { MetadataInput, PictureInput, SongCreateInput } from '@/features/metadata/domain'
import type { Song, SongPicture } from '@/generated/prisma/client'
import { prisma } from '@/infrastructure/prisma/dbClient'

/** Song scalar fields without the nested relation inputs. */
export type SongScalarFields = Omit<SongCreateInput, 'metadata' | 'pictures'>

/** Matches the songs of a folder and all of its descendant folders, leaving trashed songs out. */
function folderTreeWhere(folderPath: string) {
  return {
    deletedAt: null,
    OR: [{ folderPath }, { folderPath: { startsWith: folderPath + '/' } }]
  }
}

function nestedRelations(metadata?: MetadataInput[], pictures?: PictureInput[]) {
  return {
    ...(metadata && { metadata: { create: metadata } }),
    ...(pictures && { pictures: { create: pictures } })
  }
}

export function countSongs(): Promise<number> {
  return prisma.song.count({ where: { deletedAt: null } })
}

/**
 * Single-song lookups skip the trash: a trashed song can't be played, edited, rescanned or shared, so
 * to every caller but the trash itself it is simply "not found".
 */
export function findSongById(id: number): Promise<Song | null> {
  return prisma.song.findFirst({ where: { id, deletedAt: null } })
}

/** For the trash, which is the one place that acts on trashed songs. */
export function findSongByIdIncludingTrashed(id: number): Promise<Song | null> {
  return prisma.song.findUnique({ where: { id } })
}

export function findSongByFilePath(filePath: string): Promise<Song | null> {
  return prisma.song.findUnique({ where: { filePath } })
}

export function findSongWithMetadata(id: number) {
  return prisma.song.findFirst({ where: { id, deletedAt: null }, include: { metadata: true } })
}

/** Read-only view of a song wherever it is, for the detail panel opened from the trash. */
export function findSongWithMetadataIncludingTrashed(id: number) {
  return prisma.song.findUnique({ where: { id }, include: { metadata: true } })
}

export function findFirstSongPicture(songId: number): Promise<SongPicture | null> {
  return prisma.songPicture.findFirst({ where: { songId } })
}

/** Where a song is on disk plus what decides whether it is worth transcoding for a stream. */
export function findSongForStreaming(
  id: number
): Promise<{ filePath: string; lossless: boolean; bitrate: number | null; channels: number | null } | null> {
  return prisma.song.findFirst({
    where: { id, deletedAt: null },
    select: { filePath: true, lossless: true, bitrate: true, channels: true }
  })
}

const FILE_PATHS_CHUNK_SIZE = 500

/**
 * Where the songs among `ids` are on disk, trashed ones left out. Asked in chunks: a selection can
 * hold more ids than SQLite takes bind variables in one statement.
 */
export async function findSongFilePathsByIds(ids: number[]): Promise<string[]> {
  const filePaths: string[] = []

  for (let start = 0; start < ids.length; start += FILE_PATHS_CHUNK_SIZE) {
    const rows = await prisma.song.findMany({
      where: { id: { in: ids.slice(start, start + FILE_PATHS_CHUNK_SIZE) }, deletedAt: null },
      select: { filePath: true }
    })
    for (const row of rows) filePaths.push(row.filePath)
  }

  return filePaths
}

/** What the bulk MusicBrainz lookup matches songs to tracks on, plus the fields it may overwrite. */
export function findSongsForMusicBrainzMatch(ids: number[]) {
  return prisma.song.findMany({
    where: { id: { in: ids }, deletedAt: null },
    select: {
      id: true,
      fileName: true,
      folderPath: true,
      duration: true,
      title: true,
      artist: true,
      album: true,
      albumArtist: true,
      year: true,
      trackNumber: true,
      trackTotal: true,
      discNumber: true,
      discTotal: true,
      publisher: true,
      catalogNumber: true,
      releaseType: true,
      barcode: true,
      originalReleaseDate: true,
      genre: true
    }
  })
}

export function findSongForPeaks(
  id: number
): Promise<{ filePath: string; duration: number | null; peaks: string | null } | null> {
  return prisma.song.findFirst({
    where: { id, deletedAt: null },
    select: { filePath: true, duration: true, peaks: true }
  })
}

export async function updateSongPeaks(id: number, peaksJson: string): Promise<void> {
  await prisma.song.update({ where: { id }, data: { peaks: peaksJson } })
}

/** Modified times for every song under a folder tree (quick-scan change detection). */
export function getSongModifiedTimesInTree(folderPath: string): Promise<{ filePath: string; modifiedAt: Date | null }[]> {
  return prisma.song.findMany({
    where: folderTreeWhere(folderPath),
    select: { filePath: true, modifiedAt: true }
  })
}

/** Ids + paths for every song under a folder tree (orphan deletion). */
export function getSongIdsAndPathsInTree(folderPath: string): Promise<{ id: number; filePath: string }[]> {
  return prisma.song.findMany({
    where: folderTreeWhere(folderPath),
    select: { id: true, filePath: true }
  })
}

export async function createScannedSong(
  songFields: SongScalarFields,
  metadata?: MetadataInput[],
  pictures?: PictureInput[]
): Promise<void> {
  await prisma.song.create({
    data: { ...songFields, dateAdded: new Date(), ...nestedRelations(metadata, pictures) }
  })
}

/** Replaces a song's scalar fields, metadata and pictures, matched by file path. */
export async function replaceScannedSongByFilePath(
  filePath: string,
  songId: number,
  songFields: SongScalarFields,
  metadata?: MetadataInput[],
  pictures?: PictureInput[]
): Promise<void> {
  await prisma.songMetadata.deleteMany({ where: { songId } })
  await prisma.songPicture.deleteMany({ where: { songId } })
  await prisma.song.update({
    where: { filePath },
    data: { ...songFields, scannedAt: new Date(), ...nestedRelations(metadata, pictures) }
  })
}

/**
 * Replaces a song's scalar fields, metadata and pictures, matched by id; returns the row with its
 * metadata. Cover art is deliberately left out: callers ship this straight to the client as JSON,
 * where a `Bytes` blob serialises to `{"0":137,…}` — megabytes per song, and a bulk edit of a few
 * hundred songs is enough to kill the tab. Art is served by `/api/songs/[id]/picture` instead.
 */
export async function replaceScannedSongById(
  songId: number,
  songFields: SongScalarFields,
  metadata?: MetadataInput[],
  pictures?: PictureInput[]
) {
  await prisma.songMetadata.deleteMany({ where: { songId } })
  await prisma.songPicture.deleteMany({ where: { songId } })
  return prisma.song.update({
    where: { id: songId },
    data: { ...songFields, scannedAt: new Date(), ...nestedRelations(metadata, pictures) },
    include: { metadata: true }
  })
}

export function deleteSongById(id: number): Promise<void> {
  return prisma.song.delete({ where: { id } }).then(() => undefined)
}

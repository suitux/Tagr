import type { Song as PrismaSong, SongMetadata } from '@/generated/prisma/client'

export type Song = PrismaSong

export const ALL_SONGS_FOLDER_ID = '__all__'

export type SongWithMetadata = Song & {
  metadata: SongMetadata[]
}

export type SongSortField =
  | 'title'
  | 'artist'
  | 'sortArtist'
  | 'album'
  | 'sortAlbum'
  | 'trackNumber'
  | 'trackTotal'
  | 'discNumber'
  | 'discTotal'
  | 'year'
  | 'bpm'
  | 'genre'
  | 'style'
  | 'albumArtist'
  | 'sortAlbumArtist'
  | 'composer'
  | 'conductor'
  | 'comment'
  | 'grouping'
  | 'publisher'
  | 'catalogNumber'
  | 'releaseType'
  | 'lyricist'
  | 'barcode'
  | 'work'
  | 'originalReleaseDate'
  | 'copyright'
  | 'rating'
  | 'compilation'
  | 'duration'
  | 'bitrate'
  | 'sampleRate'
  | 'channels'
  | 'bitsPerSample'
  | 'encoder'
  | 'fileName'
  | 'folderPath'
  | 'fileSize'
  | 'extension'
  | 'createdAt'
  | 'modifiedAt'
  | 'dateAdded'
  | 'lastPlayed'
  | 'playCount'
  /** Both null unless the song came in through an upload. */
  | 'uploadedAt'
  | 'uploadedBy'
  /** Only exists on `Listen`, not on `Song` — see `LISTEN_ONLY_FIELDS`. */
  | 'listenedAt'

/** The subset of {@link SongSortField} that is an actual column of the `Song` table. */
export type SongScalarField = Exclude<SongSortField, 'listenedAt'>

export type SongSortDirection = 'asc' | 'desc'

export const METADATA_COLUMN_PREFIX = 'meta:'

export type MetadataColumnId = `meta:${string}`
export type ColumnField = SongSortField | MetadataColumnId

export function isMetadataColumnId(id: ColumnField | string): id is MetadataColumnId {
  return id.startsWith(METADATA_COLUMN_PREFIX)
}

export function getMetadataKeyFromColumnId(id: MetadataColumnId | string): string {
  return id.slice(METADATA_COLUMN_PREFIX.length)
}

export type SongColumnFilters = Partial<Record<ColumnField, string>>

export const NUMERIC_SONG_FIELDS: Set<ColumnField> = new Set([
  'trackNumber',
  'trackTotal',
  'discNumber',
  'discTotal',
  'year',
  'bpm',
  'rating',
  'playCount',
  'bitrate',
  'sampleRate',
  'channels',
  'bitsPerSample',
  'fileSize'
])

export const DURATION_SONG_FIELDS: Set<ColumnField> = new Set(['duration'])

export const BOOLEAN_SONG_FIELDS: Set<ColumnField> = new Set(['compilation'])

export const SELECT_SONG_FIELDS: Set<ColumnField> = new Set([
  'genre',
  'style',
  'publisher',
  'releaseType',
  'albumArtist',
  'composer',
  'conductor',
  'extension',
  'encoder',
  'uploadedBy'
])

export const DATE_SONG_FIELDS: Set<ColumnField> = new Set([
  'dateAdded',
  'lastPlayed',
  'modifiedAt',
  'createdAt',
  'originalReleaseDate',
  'uploadedAt',
  'listenedAt'
])

export const RECENTLY_LISTENED_ONLY_FIELDS: Set<ColumnField> = new Set(['listenedAt'])

export const FILTERS_MULTI_VALUE_SEPARATOR = '||'

export { MUSIC_EXTENSIONS, type MusicExtension } from 'audiotagr/tags'

export const MIME_TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.m4b': 'audio/mp4',
  '.wma': 'audio/x-ms-wma',
  '.aiff': 'audio/aiff'
}

export const RESTART_SONG_THRESHOLD_S = 3

export const MAX_COVER_IMAGE_BYTES = 20 * 1024 * 1024

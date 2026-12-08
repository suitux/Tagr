'use client'

import { ClockIcon } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import NameCell from '@/components/panels/main-content/components/columns/components/name-cell'
import { RowSelectCheckbox } from '@/components/panels/main-content/components/columns/components/row-select-checkbox'
import { SelectAllHeaderCheckbox } from '@/components/panels/main-content/components/columns/components/select-all-header-checkbox'
import type { RecentlyListenedSongRow } from '@/features/scrobbling/domain'
import type { Song } from '@/features/songs/domain'
import { useMusicalKeyFormat } from '@/features/songs/hooks/use-musical-key-format'
import { joinMultiValue, stripKeyPrefix } from '@/features/songs/metadata-helpers'
import type { SongMetadata } from '@/generated/prisma/client'
import { cn } from '@/lib/utils'
import type { Column, ColumnDef } from '@tanstack/react-table'
import { formatDate, formatDuration, formatFileSize } from '../../utils'
import { MusicalKeyBadge } from './components/musical-key-badge'
import { PurgeCountdownCell } from './components/purge-countdown-cell'
import { SortableHeader } from './components/sortable-header'

const textCell = (value: string | null | undefined) => (
  <span className='text-sm text-muted-foreground'>{value ?? ''}</span>
)

const numericCell = (value: number | null | undefined) => (
  <span className='text-sm text-muted-foreground text-right block'>{value ?? ''}</span>
)

const booleanCell = (value: boolean | null | undefined) => (
  <span className='text-sm text-muted-foreground'>{value ? 'Yes' : ''}</span>
)

const dateCell = (value: Date | null | undefined) => (
  <div className='flex items-center justify-end gap-1.5 text-sm text-muted-foreground'>
    <ClockIcon className='w-3.5 h-3.5' />
    <span>{formatDate(value ?? null)}</span>
  </div>
)

interface UseSongColumnsOptions {
  selectionActive?: boolean
  totalSongs?: number | null
  /** Recently-played only: prepends the play date, which lives on the listen and not on the song. */
  includeListenedAt?: boolean
  /** Trash only: adds how long until each song is purged and the folder it was deleted from. */
  includePurgeCountdown?: boolean
}

export function useSongColumns(metadataKeys: string[] = [], options: UseSongColumnsOptions = {}): ColumnDef<Song>[] {
  const t = useTranslations('fields')
  const { format: keyFormat } = useMusicalKeyFormat()
  const {
    selectionActive = false,
    totalSongs = null,
    includeListenedAt = false,
    includePurgeCountdown = false
  } = options

  const metadataColumns: ColumnDef<Song>[] = useMemo(
    () =>
      metadataKeys.map(key => ({
        id: `meta:${key}` as string,
        accessorFn: (song: Song) => {
          const meta = (song as Song & { metadata?: SongMetadata[] }).metadata
          if (!meta) return ''
          const entries = meta.filter(m => stripKeyPrefix(m.key) === key)
          return joinMultiValue(entries.map(e => e.value)) ?? ''
        },
        header: ({ column }: { column: Column<Song> }) => (
          <SortableHeader column={column} label={key} enableColumnFilter={true} />
        ),
        cell: ({ getValue }: { getValue: () => unknown }) => textCell(getValue() as string),
        size: 140
      })),
    [metadataKeys]
  )

  const selectColumn: ColumnDef<Song> = {
    id: '__select',
    size: 36,
    enableHiding: false,
    enableResizing: false,
    enableSorting: false,
    header: () => <SelectAllHeaderCheckbox totalSongs={totalSongs} />,
    cell: ({ row }) => <RowSelectCheckbox songId={row.original.id} />
  }

  const listenedAtColumn: ColumnDef<Song> = {
    id: 'listenedAt',
    accessorFn: (song: Song) => (song as RecentlyListenedSongRow).listenedAt,
    header: ({ column }) => <SortableHeader column={column} label={t('listenedAt')} />,
    cell: ({ getValue }) => dateCell(getValue() as Date),
    size: 90,
    enableHiding: false
  }

  const purgeCountdownColumn: ColumnDef<Song> = {
    id: 'purgeCountdown',
    header: () => <span>{t('purgeIn')}</span>,
    cell: ({ row }) => <PurgeCountdownCell deletedAt={row.original.deletedAt} />,
    size: 110,
    enableHiding: false,
    enableSorting: false
  }

  // Where a restore would put the song back; its `folderPath` now points inside `__tagr_trash__`.
  const originalFolderColumn: ColumnDef<Song> = {
    id: 'originalFolder',
    header: () => <span>{t('originalFolder')}</span>,
    cell: ({ row }) => {
      const original = row.original.originalFilePath
      return textCell(original ? original.slice(0, original.lastIndexOf('/')) : null)
    },
    size: 280,
    enableHiding: false,
    enableSorting: false
  }

  return [
    ...(selectionActive ? [selectColumn] : []),
    ...(includeListenedAt ? [listenedAtColumn] : []),
    // --- Track number: leads the row, like an album track listing ---
    {
      id: 'trackNumber',
      accessorKey: 'trackNumber',
      header: ({ column }) => <SortableHeader column={column} label={t('trackNumber')} justify={'end'} />,
      cell: ({ row }) => numericCell(row.original.trackNumber),
      size: 80
    },
    ...(includePurgeCountdown ? [purgeCountdownColumn] : []),
    // --- Name (always visible, not hideable) ---
    {
      id: 'title',
      accessorKey: 'title',
      header: ({ column }) => <SortableHeader column={column} label={t('title')} />,
      cell: ({ row }) => <NameCell song={row.original} />,
      enableHiding: false
    },
    ...(includePurgeCountdown ? [originalFolderColumn] : []),
    // --- Music Info ---
    {
      id: 'artist',
      accessorKey: 'artist',
      header: ({ column }) => <SortableHeader column={column} label={t('artist')} />,
      cell: ({ row }) => textCell(row.original.artist),
      size: 160
    },
    {
      id: 'sortArtist',
      accessorKey: 'sortArtist',
      header: ({ column }) => <SortableHeader column={column} label={t('sortArtist')} />,
      cell: ({ row }) => textCell(row.original.sortArtist),
      size: 160
    },
    {
      id: 'album',
      accessorKey: 'album',
      header: ({ column }) => <SortableHeader column={column} label={t('album')} />,
      cell: ({ row }) => textCell(row.original.album),
      size: 180
    },
    {
      id: 'sortAlbum',
      accessorKey: 'sortAlbum',
      header: ({ column }) => <SortableHeader column={column} label={t('sortAlbum')} />,
      cell: ({ row }) => textCell(row.original.sortAlbum),
      size: 180
    },
    {
      id: 'trackTotal',
      accessorKey: 'trackTotal',
      header: ({ column }) => <SortableHeader column={column} label={t('trackTotal')} justify={'end'} />,
      cell: ({ row }) => numericCell(row.original.trackTotal),
      size: 100
    },
    {
      id: 'discNumber',
      accessorKey: 'discNumber',
      header: ({ column }) => <SortableHeader column={column} label={t('discNumber')} justify={'end'} />,
      cell: ({ row }) => numericCell(row.original.discNumber),
      size: 80
    },
    {
      id: 'discTotal',
      accessorKey: 'discTotal',
      header: ({ column }) => <SortableHeader column={column} label={t('discTotal')} justify={'end'} />,
      cell: ({ row }) => numericCell(row.original.discTotal),
      size: 100
    },
    {
      id: 'year',
      accessorKey: 'year',
      header: ({ column }) => <SortableHeader column={column} label={t('year')} justify={'end'} />,
      cell: ({ row }) => numericCell(row.original.year),
      size: 80
    },
    {
      id: 'bpm',
      accessorKey: 'bpm',
      header: ({ column }) => <SortableHeader column={column} label={t('bpm')} justify='center' />,
      cell: ({ row }) => (
        <span
          className={cn(
            'block text-center text-sm',
            row.original.bpmSource === 'analysis' ? 'text-primary' : 'text-muted-foreground'
          )}
        >
          {row.original.bpm ?? ''}
        </span>
      ),
      size: 80
    },
    {
      id: 'musicalKey',
      accessorKey: 'musicalKey',
      header: ({ column }) => <SortableHeader column={column} label={t('musicalKey')} justify='center' />,
      cell: ({ row }) => (
        <div className='flex justify-center'>
          <MusicalKeyBadge
            value={row.original.musicalKey}
            format={keyFormat}
            estimated={row.original.musicalKeySource === 'analysis'}
          />
        </div>
      ),
      size: 100
    },
    {
      id: 'genre',
      accessorKey: 'genre',
      header: ({ column }) => <SortableHeader column={column} label={t('genre')} />,
      cell: ({ row }) => textCell(row.original.genre),
      size: 120
    },
    {
      id: 'style',
      accessorKey: 'style',
      header: ({ column }) => <SortableHeader column={column} label={t('style')} />,
      cell: ({ row }) => textCell(row.original.style),
      size: 120
    },
    {
      id: 'albumArtist',
      accessorKey: 'albumArtist',
      header: ({ column }) => <SortableHeader column={column} label={t('albumArtist')} />,
      cell: ({ row }) => textCell(row.original.albumArtist),
      size: 160
    },
    {
      id: 'sortAlbumArtist',
      accessorKey: 'sortAlbumArtist',
      header: ({ column }) => <SortableHeader column={column} label={t('sortAlbumArtist')} />,
      cell: ({ row }) => textCell(row.original.sortAlbumArtist),
      size: 160
    },
    {
      id: 'composer',
      accessorKey: 'composer',
      header: ({ column }) => <SortableHeader column={column} label={t('composer')} />,
      cell: ({ row }) => textCell(row.original.composer),
      size: 160
    },
    {
      id: 'conductor',
      accessorKey: 'conductor',
      header: ({ column }) => <SortableHeader column={column} label={t('conductor')} />,
      cell: ({ row }) => textCell(row.original.conductor),
      size: 160
    },
    {
      id: 'comment',
      accessorKey: 'comment',
      header: ({ column }) => <SortableHeader column={column} label={t('comment')} />,
      cell: ({ row }) => textCell(row.original.comment),
      size: 200
    },
    {
      id: 'grouping',
      accessorKey: 'grouping',
      header: ({ column }) => <SortableHeader column={column} label={t('grouping')} />,
      cell: ({ row }) => textCell(row.original.grouping),
      size: 140
    },
    {
      id: 'publisher',
      accessorKey: 'publisher',
      header: ({ column }) => <SortableHeader column={column} label={t('publisher')} />,
      cell: ({ row }) => textCell(row.original.publisher),
      size: 160
    },
    {
      id: 'catalogNumber',
      accessorKey: 'catalogNumber',
      header: ({ column }) => <SortableHeader column={column} label={t('catalogNumber')} />,
      cell: ({ row }) => textCell(row.original.catalogNumber),
      size: 140
    },
    {
      id: 'releaseType',
      accessorKey: 'releaseType',
      header: ({ column }) => <SortableHeader column={column} label={t('releaseType')} />,
      cell: ({ row }) => textCell(row.original.releaseType),
      size: 120
    },
    {
      id: 'lyricist',
      accessorKey: 'lyricist',
      header: ({ column }) => <SortableHeader column={column} label={t('lyricist')} />,
      cell: ({ row }) => textCell(row.original.lyricist),
      size: 160
    },
    {
      id: 'barcode',
      accessorKey: 'barcode',
      header: ({ column }) => <SortableHeader column={column} label={t('barcode')} />,
      cell: ({ row }) => textCell(row.original.barcode),
      size: 140
    },
    {
      id: 'work',
      accessorKey: 'work',
      header: ({ column }) => <SortableHeader column={column} label={t('work')} />,
      cell: ({ row }) => textCell(row.original.work),
      size: 160
    },
    {
      id: 'originalReleaseDate',
      accessorKey: 'originalReleaseDate',
      header: ({ column }) => <SortableHeader column={column} label={t('originalReleaseDate')} />,
      cell: ({ row }) => dateCell(row.original.originalReleaseDate),
      size: 160
    },
    {
      id: 'copyright',
      accessorKey: 'copyright',
      header: ({ column }) => <SortableHeader column={column} label={t('copyright')} />,
      cell: ({ row }) => textCell(row.original.copyright),
      size: 180
    },
    {
      id: 'rating',
      accessorKey: 'rating',
      header: ({ column }) => <SortableHeader column={column} label={t('rating')} justify={'end'} />,
      cell: ({ row }) => numericCell(row.original.rating),
      size: 80
    },
    {
      id: 'compilation',
      accessorKey: 'compilation',
      header: ({ column }) => <SortableHeader column={column} label={t('compilation')} />,
      cell: ({ row }) => booleanCell(row.original.compilation),
      size: 100
    },
    // --- Stats ---
    {
      id: 'dateAdded',
      accessorKey: 'dateAdded',
      header: ({ column }) => <SortableHeader column={column} label={t('dateAdded')} />,
      cell: ({ row }) => dateCell(row.original.dateAdded),
      size: 160
    },
    {
      id: 'lastPlayed',
      accessorKey: 'lastPlayed',
      header: ({ column }) => <SortableHeader column={column} label={t('lastPlayed')} />,
      cell: ({ row }) => dateCell(row.original.lastPlayed),
      size: 160
    },
    {
      id: 'playCount',
      accessorKey: 'playCount',
      header: ({ column }) => <SortableHeader column={column} label={t('playCount')} justify={'end'} />,
      cell: ({ row }) => numericCell(row.original.playCount),
      size: 100
    },
    // --- File info ---
    {
      id: 'modifiedAt',
      accessorKey: 'modifiedAt',
      header: ({ column }) => <SortableHeader column={column} label={t('modifiedAt')} justify={'end'} />,
      cell: ({ row }) => dateCell(row.original.modifiedAt),
      size: 160
    },
    {
      id: 'createdAt',
      accessorKey: 'createdAt',
      header: ({ column }) => <SortableHeader column={column} label={t('createdAt')} />,
      cell: ({ row }) => dateCell(row.original.createdAt),
      size: 160
    },
    {
      id: 'fileSize',
      accessorKey: 'fileSize',
      header: ({ column }) => <SortableHeader column={column} label={t('fileSize')} justify={'end'} />,
      cell: ({ row }) => (
        <span className='text-sm text-muted-foreground text-right block'>{formatFileSize(row.original.fileSize)}</span>
      ),
      size: 120
    },
    {
      id: 'duration',
      accessorKey: 'duration',
      header: ({ column }) => <SortableHeader column={column} label={t('duration')} />,
      cell: ({ row }) => textCell(formatDuration(row.original.duration)),
      size: 80
    },
    {
      id: 'bitrate',
      accessorKey: 'bitrate',
      header: ({ column }) => <SortableHeader column={column} label={t('bitrate')} />,
      cell: ({ row }) => textCell(row.original.bitrate ? `${Math.round(row.original.bitrate / 1000)} kbps` : ''),
      size: 100
    },
    {
      id: 'bitsPerSample',
      accessorKey: 'bitsPerSample',
      header: ({ column }) => <SortableHeader column={column} label={t('bitsPerSample')} />,
      cell: ({ row }) => textCell(row.original.bitsPerSample ? `${row.original.bitsPerSample}-bit` : ''),
      size: 80
    },
    {
      id: 'sampleRate',
      accessorKey: 'sampleRate',
      header: ({ column }) => <SortableHeader column={column} label={t('sampleRate')} />,
      cell: ({ row }) => textCell(row.original.sampleRate ? `${(row.original.sampleRate / 1000).toFixed(1)} kHz` : ''),
      size: 100
    },
    {
      id: 'channels',
      accessorKey: 'channels',
      header: ({ column }) => <SortableHeader column={column} label={t('channels')} justify={'end'} />,
      cell: ({ row }) => numericCell(row.original.channels),
      size: 80
    },
    {
      id: 'extension',
      accessorKey: 'extension',
      header: ({ column }) => <SortableHeader column={column} label={t('extension')} />,
      cell: ({ row }) => textCell(row.original.extension.toUpperCase()),
      size: 80
    },
    {
      id: 'encoder',
      accessorKey: 'encoder',
      header: ({ column }) => <SortableHeader column={column} label={t('encoder')} />,
      cell: ({ row }) => textCell(row.original.encoder),
      size: 140
    },
    {
      id: 'fileName',
      accessorKey: 'fileName',
      header: ({ column }) => <SortableHeader column={column} label={t('fileName')} />,
      cell: ({ row }) => textCell(row.original.fileName),
      size: 200
    },
    {
      id: 'folderPath',
      accessorKey: 'folderPath',
      header: ({ column }) => <SortableHeader column={column} label={t('folderPath')} />,
      cell: ({ row }) => textCell(row.original.folderPath),
      size: 250
    },
    ...metadataColumns
  ]
}

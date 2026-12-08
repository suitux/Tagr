'use client'

import { FilterXIcon, LoaderCircle } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { BulkActionBar } from '@/components/bulk-action-bar/bulk-action-bar'
import useColumnVisibility from '@/components/panels/main-content/components/columns/hooks/use-column-visibility'
import { SaveAnalysisDialog } from '@/components/save-analysis-dialog'
import { Button } from '@/components/ui/button'
import { DataTable } from '@/components/ui/data-table'
import { type ColumnSizingState, DEFAULT_COLUMN_SIZING } from '@/features/config/domain'
import { useConfig } from '@/features/config/hooks/use-config'
import { useUpdateConfig } from '@/features/config/hooks/use-update-config'
import { genericJsonObjectParser } from '@/features/config/parsers'
import { type ColumnField, Song } from '@/features/songs/domain'
import { useAnalyzeSong } from '@/features/songs/hooks/use-analyze-song'
import { useMetadataKeys } from '@/features/songs/hooks/use-metadata-keys'
import { useSortOrder } from '@/features/songs/hooks/use-sort-order'
import { useDelayedLoading } from '@/hooks/use-delayed-loading'
import { useKeyPress } from '@/hooks/use-key-press'
import { useSelectedSong } from '@/hooks/use-selected-song'
import { cn } from '@/lib/utils'
import { useBulkSelectionStore, useIsSelectionActive } from '@/stores/bulk-selection-store'
import { useHomeStore, useIsAnyFilterActive } from '@/stores/home-store'
import type { SortingState, VisibilityState } from '@tanstack/react-table'
import { useSongColumns } from './columns/columns'
import { MainContentEmptyFilesState } from './main-content-empty-files-state'
import ColumnSelector from './main-content-file-list-column-selector'
import { MainContentNoFilterResults } from './main-content-no-filter-results'
import { SavedFiltersDropdown } from './saved-filters-dropdown'
import { SelectAllSongsButton } from './select-all-songs-button'
import { SongRowContextMenu } from './song-row-context-menu'

export interface SongsDataTableProps {
  songs: Song[]
  totalSongs: number | null
  isLoadingSongs: boolean
  isRefetching: boolean
  fetchNextPage: () => unknown
  hasNextPage: boolean
  isFetchingNextPage: boolean
  showSavedFiltersDropdown?: boolean
  includeListenedAt?: boolean
  includePurgeCountdown?: boolean
  /** Shown instead of the "scan your library" card when there is nothing to list. */
  EmptyState?: React.ComponentType
  getRowId?: (song: Song) => string
  selectedRowId?: string | null
  onRowSelect?: (song: Song) => void
}

export function SongsDataTable({
  songs,
  totalSongs,
  isLoadingSongs,
  isRefetching,
  fetchNextPage,
  hasNextPage,
  isFetchingNextPage,
  showSavedFiltersDropdown = true,
  includeListenedAt = false,
  includePurgeCountdown = false,
  EmptyState = MainContentEmptyFilesState,
  getRowId = (song: Song) => String(song.id),
  selectedRowId,
  onRowSelect
}: SongsDataTableProps) {
  const tCommon = useTranslations('common')
  const [saveAnalysisSongId, setSaveAnalysisSongId] = useState<number | null>(null)
  const { analyzeSong, isPending: isAnalyzing } = useAnalyzeSong()
  const { selectedSongId, setSelectedSongId } = useSelectedSong()
  const { sorting, setSorting, clearSorting } = useSortOrder({ allowListenFields: includeListenedAt })
  const clearColumnFilters = useHomeStore(s => s.clearColumnFilters)
  const setSearch = useHomeStore(s => s.setSearch)
  const isAnyFilterActive = useIsAnyFilterActive()

  const tFiles = useTranslations('files')

  const handleClearFilters = () => {
    clearColumnFilters()
    setSearch('')
  }

  const { data: metadataKeys = [] } = useMetadataKeys()
  const selectionActive = useIsSelectionActive()
  const toggleSelection = useBulkSelectionStore(s => s.toggle)
  const clearSelection = useBulkSelectionStore(s => s.clear)
  useKeyPress('Escape', clearSelection, { enabled: selectionActive })

  const columns = useSongColumns(metadataKeys, {
    selectionActive,
    totalSongs,
    includeListenedAt,
    includePurgeCountdown
  })
  const { data: columnVisibility } = useColumnVisibility({ columns })

  const SongRowWrapper = useCallback(
    ({ row, children }: { row: Song; children: React.ReactNode }) => (
      <SongRowContextMenu
        row={row}
        totalSongs={totalSongs}
        onSaveAnalysis={setSaveAnalysisSongId}
        onAnalyze={analyzeSong}
        isAnalyzing={isAnalyzing}
      >
        {children}
      </SongRowContextMenu>
    ),
    [totalSongs, analyzeSong, isAnalyzing]
  )

  const activeColumnsCount = Object.values(columnVisibility || {}).filter(Boolean).length

  const showLoading = useDelayedLoading(isRefetching)

  const { mutate: updateConfig } = useUpdateConfig({ parser: genericJsonObjectParser })

  const setColumnVisibility = (value: VisibilityState) => {
    updateConfig({ key: 'columnVisibility', value: JSON.stringify(value) })
  }

  // Column widths are a per-user setting shared by every song list (folders, playlists, history, trash).
  const { data: columnSizing, isPending: isColumnSizingPending } = useConfig({
    key: 'columnSizing',
    parser: v => genericJsonObjectParser<ColumnSizingState>(v),
    defaultData: DEFAULT_COLUMN_SIZING
  })

  const saveColumnSizing = useCallback(
    (value: ColumnSizingState) => updateConfig({ key: 'columnSizing', value: JSON.stringify(value) }),
    [updateConfig]
  )

  const tableSorting: SortingState = useMemo(
    () => (sorting.sortField ? [{ id: sorting.sortField, desc: sorting.sort === 'desc' }] : []),
    [sorting]
  )

  const onSortingChange = useCallback(
    (updaterOrValue: SortingState | ((prev: SortingState) => SortingState)) => {
      const newSorting = typeof updaterOrValue === 'function' ? updaterOrValue(tableSorting) : updaterOrValue
      if (newSorting.length === 0) {
        clearSorting()
      } else {
        const { id, desc } = newSorting[0]
        setSorting(id as ColumnField, desc ? 'desc' : 'asc')
      }
    },
    [tableSorting, setSorting, clearSorting]
  )

  const handleScrollEnd = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) {
      void fetchNextPage()
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  if (songs.length === 0 && !isLoadingSongs && !isAnyFilterActive) {
    return <EmptyState />
  }

  return (
    <div className='pt-4 px-2 md:px-4 flex flex-col overflow-hidden flex-1'>
      <div className='flex justify-between mb-2'>
        <div className={'flex items-center gap-4'}>
          {isAnyFilterActive && (
            <Button variant='outline' size='sm' onClick={handleClearFilters}>
              <FilterXIcon />
              {tFiles('clearFilters')}
            </Button>
          )}
          <div className={cn('flex items-center justify-center py-1.5 gap-2', { invisible: !showLoading })}>
            <LoaderCircle className='h-4 w-4 animate-spin text-muted-foreground' />
            {tCommon('loading')}
          </div>
        </div>
        <div className={'flex gap-2'}>
          <SelectAllSongsButton totalSongs={totalSongs} />
          {showSavedFiltersDropdown && <SavedFiltersDropdown />}
          <ColumnSelector
            columns={columns}
            columnVisibility={columnVisibility!}
            onColumnVisibilityChange={setColumnVisibility}
          />
        </div>
      </div>

      <DataTable
        // The table reads its starting widths once, so it mounts only when the stored ones are known.
        key={isColumnSizingPending ? 'sizing-pending' : 'sizing-ready'}
        initialColumnSizing={columnSizing ?? undefined}
        onColumnSizingCommit={saveColumnSizing}
        columns={columns}
        data={songs}
        getRowId={getRowId}
        selectedRowId={
          selectedRowId !== undefined ? selectedRowId : selectedSongId != null ? String(selectedSongId) : null
        }
        onRowClick={(song: Song) => {
          if (selectionActive) {
            toggleSelection(song.id)
            return
          }
          setSelectedSongId?.(song.id)
          onRowSelect?.(song)
        }}
        sorting={tableSorting}
        onSortingChange={onSortingChange}
        columnVisibility={columnVisibility}
        onColumnVisibilityChange={value => {
          setColumnVisibility(value as VisibilityState)
        }}
        onScrollEnd={handleScrollEnd}
        EmptyStateComponent={() => <MainContentNoFilterResults activeColumnsCount={activeColumnsCount} />}
        RowWrapper={SongRowWrapper}
      />
      {isFetchingNextPage && (
        <div className='flex items-center justify-center py-3'>
          <LoaderCircle className='h-5 w-5 animate-spin text-muted-foreground' />
        </div>
      )}
      {saveAnalysisSongId !== null && (
        <SaveAnalysisDialog
          open
          onOpenChange={open => {
            if (!open) setSaveAnalysisSongId(null)
          }}
          target={{ mode: 'ids', songIds: [saveAnalysisSongId] }}
        />
      )}
      <BulkActionBar loadedSongs={songs} />
    </div>
  )
}

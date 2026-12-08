'use client'

import {
  AudioLinesIcon,
  CheckSquareIcon,
  DownloadIcon,
  SaveIcon,
  FolderCheckIcon,
  HistoryIcon,
  ImageUpIcon,
  ListChecksIcon,
  Trash2Icon,
  XIcon,
  type LucideIcon
} from 'lucide-react'
import { type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { type Song } from '@/features/songs/domain'
import { useCanEditSong } from '@/features/songs/hooks/use-can-edit-song'
import { useCanManageTrash } from '@/features/trash/hooks/use-can-manage-trash'
import { useSelectionContext } from '@/hooks/use-selection-context'
import {
  type SelectionContext,
  useBulkSelectionStore,
  useIsSelectionActive,
  useSelectionCount
} from '@/stores/bulk-selection-store'
import { useHomeStore } from '@/stores/home-store'
import { SongRowTrashItems } from './song-row-trash-items'

const SELECT_ALL_ACTIONS = {
  folder: { icon: FolderCheckIcon, labelKey: 'contextMenu.selectAllFolder' },
  'smart-playlist': { icon: ListChecksIcon, labelKey: 'contextMenu.selectAllPlaylist' },
  'recent-listens': { icon: HistoryIcon, labelKey: 'contextMenu.selectAllRecent' },
  trash: { icon: Trash2Icon, labelKey: 'contextMenu.selectAllTrash' }
} as const satisfies Record<SelectionContext['type'], { icon: LucideIcon; labelKey: string }>

interface SongRowContextMenuProps {
  row: Song
  children: ReactNode
  totalSongs: number | null
  onSaveAnalysis?: (songId: number) => void
  onAnalyze: (songId: number) => void
  isAnalyzing: boolean
}

export function SongRowContextMenu({
  row,
  children,
  totalSongs,
  onSaveAnalysis,
  onAnalyze,
  isAnalyzing
}: SongRowContextMenuProps) {
  const tBulk = useTranslations('bulkEdit')
  const tAnalysis = useTranslations('analysis')
  const canEdit = useCanEditSong()

  const context = useSelectionContext()

  const toggle = useBulkSelectionStore(s => s.toggle)
  const selectAllInContext = useBulkSelectionStore(s => s.selectAllInContext)
  const clear = useBulkSelectionStore(s => s.clear)
  const isActive = useIsSelectionActive()
  const selectionCount = useSelectionCount()
  const setCoverPickerOpen = useHomeStore(s => s.setBulkCoverPickerOpen)
  const canManageTrash = useCanManageTrash()

  const handleSelectAll = () => {
    if (!context || totalSongs === null || totalSongs === 0) return
    selectAllInContext(context, totalSongs)
  }

  const { icon: AllIcon, labelKey } = SELECT_ALL_ACTIONS[context?.type ?? 'folder']

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
        <ContextMenuContent>
          {canEdit && context?.type !== 'trash' && (row.bpm == null || row.bpm <= 0 || !row.musicalKey?.trim()) && (
            <ContextMenuItem disabled={isAnalyzing} onSelect={() => onAnalyze(row.id)}>
              <AudioLinesIcon />
              {tAnalysis('analyzeTrack')}
            </ContextMenuItem>
          )}
          {canEdit &&
            context?.type !== 'trash' &&
            (row.bpmSource === 'analysis' || row.musicalKeySource === 'analysis') && (
              <ContextMenuItem onSelect={() => onSaveAnalysis?.(row.id)}>
                <SaveIcon />
                {tAnalysis('save')}
              </ContextMenuItem>
            )}
          {context?.type !== 'trash' && (
            <ContextMenuItem asChild>
              <a href={`/api/songs/${row.id}/download`}>
                <DownloadIcon />
                {tBulk('download')}
              </a>
            </ContextMenuItem>
          )}
          <ContextMenuItem onSelect={() => toggle(row.id)}>
            <CheckSquareIcon />
            {tBulk('contextMenu.selectSong')}
          </ContextMenuItem>
          <ContextMenuItem onSelect={handleSelectAll} disabled={totalSongs === null || totalSongs === 0}>
            <AllIcon />
            {tBulk(labelKey)}
          </ContextMenuItem>
          {isActive && (
            <>
              <ContextMenuSeparator />
              {selectionCount > 1 && context?.type !== 'trash' && (
                <ContextMenuItem onSelect={() => setCoverPickerOpen(true)}>
                  <ImageUpIcon />
                  {tBulk('contextMenu.setCover')}
                </ContextMenuItem>
              )}
              <ContextMenuItem onSelect={() => clear()}>
                <XIcon />
                {tBulk('contextMenu.clearSelection')}
              </ContextMenuItem>
            </>
          )}
          {canManageTrash && (
            <>
              <ContextMenuSeparator />
              <SongRowTrashItems song={row} inTrash={context?.type === 'trash'} />
            </>
          )}
        </ContextMenuContent>
      </ContextMenu>
    </>
  )
}

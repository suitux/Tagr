'use client'

import {
  ArchiveRestoreIcon,
  AudioLinesIcon,
  DownloadIcon,
  ImageIcon,
  ImageUpIcon,
  PencilIcon,
  SaveIcon,
  Trash2Icon,
  XIcon
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useBreakpoint } from '@/hooks/use-breakpoint'
import MusicBrainzIcon from '@/icons/musicbrainz.svg'
import { cn } from '@/lib/utils'
import { usePlayerStore } from '@/stores/player-store'

interface BulkActionBarPillProps {
  count: number
  busy: boolean
  onCancel: () => void
  onEdit: () => void
  onSetCover: () => void
  onFetchCovers: () => void
  onMusicBrainz: () => void
  onSaveAnalysis?: () => void
  onAnalyze?: () => void
  canDownload: boolean
  /** `library`: offer moving to the trash; `trash`: restore / delete for good instead of editing; `null`: neither. */
  trashMode: 'library' | 'trash' | null
  /** Removing files for good is reserved to admins. */
  canDeletePermanently: boolean
  onMoveToTrash: () => void
  onRestore: () => void
  onDeletePermanently: () => void
}

export function BulkActionBarPill({
  count,
  busy,
  onCancel,
  onEdit,
  onSetCover,
  onFetchCovers,
  onMusicBrainz,
  onSaveAnalysis,
  onAnalyze,
  canDownload,
  trashMode,
  canDeletePermanently,
  onMoveToTrash,
  onRestore,
  onDeletePermanently
}: BulkActionBarPillProps) {
  const tBulk = useTranslations('bulkEdit')
  const tTrash = useTranslations('trash')
  const tAnalysis = useTranslations('analysis')
  const disabled = count === 0 || busy
  const breakpoint = useBreakpoint()
  const hasPlayer = usePlayerStore(s => s.currentSong) !== null
  const isMobile = breakpoint !== 'desktop'

  return (
    <div
      className={cn(
        'pointer-events-none fixed inset-x-0 z-40 flex justify-center px-3 sm:px-4',
        // Desktop: small offset from bottom.
        'bottom-6',
        // Mobile/tablet: clear the bottom nav (56px) + small gap.
        isMobile && (hasPlayer ? 'bottom-[8.25rem]' : 'bottom-[4.5rem]')
      )}
      style={{ paddingBottom: isMobile ? 'env(safe-area-inset-bottom, 0px)' : undefined }}
      data-slot='bulk-action-bar'
    >
      <div className='pointer-events-auto flex w-full max-w-[min(calc(100vw-1.5rem),32rem)] items-center gap-2 rounded-full border border-primary/30 bg-popover/95 px-2.5 py-2 text-popover-foreground shadow-[0_12px_32px_-8px_rgba(0,0,0,0.35)] ring-1 ring-foreground/10 backdrop-blur-md animate-in slide-in-from-bottom-4 fade-in duration-200 sm:w-auto sm:max-w-none sm:gap-2.5 sm:px-3'>
        <Button
          variant='ghost'
          size='icon-sm'
          onClick={onCancel}
          disabled={busy}
          aria-label={tBulk('actionBar.cancel')}
        >
          <XIcon />
        </Button>
        <div className='flex min-w-0 flex-1 items-center gap-2 pr-1 sm:flex-none'>
          <span className='truncate text-xs font-semibold sm:text-sm'>
            {tBulk('actionBar.selectedCount', { count })}
          </span>
        </div>
        <span className='hidden h-5 w-px bg-border sm:block' />
        {trashMode === 'trash' ? (
          <>
            <Button size='sm' onClick={onRestore} disabled={disabled} aria-label={tTrash('actions.restore')}>
              <ArchiveRestoreIcon />
              <span className='hidden sm:inline'>{tTrash('actions.restore')}</span>
            </Button>
            {canDeletePermanently && (
              <Button
                variant='destructive'
                size='sm'
                onClick={onDeletePermanently}
                disabled={disabled}
                aria-label={tTrash('actions.delete')}
              >
                <Trash2Icon />
                <span className='hidden sm:inline'>{tTrash('actions.delete')}</span>
              </Button>
            )}
          </>
        ) : (
          <>
            {canDownload && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant='secondary'
                    size='icon-sm'
                    type='submit'
                    form='bulk-download-form'
                    disabled={disabled}
                    aria-label={tBulk('download')}
                  >
                    <DownloadIcon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{tBulk('download')}</TooltipContent>
              </Tooltip>
            )}
            <Button size='sm' onClick={onEdit} disabled={disabled} aria-label={tBulk('actionBar.edit')}>
              <PencilIcon />
              <span className='hidden sm:inline'>{tBulk('actionBar.edit')}</span>
            </Button>
            {onAnalyze && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant='secondary'
                    size='icon-sm'
                    onClick={onAnalyze}
                    disabled={disabled}
                    aria-label={tAnalysis('analyzeSelection')}
                  >
                    <AudioLinesIcon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{tAnalysis('analyzeSelection')}</TooltipContent>
              </Tooltip>
            )}
            {onSaveAnalysis && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant='secondary'
                    size='icon-sm'
                    onClick={onSaveAnalysis}
                    disabled={disabled}
                    aria-label={tAnalysis('save')}
                  >
                    <SaveIcon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{tAnalysis('save')}</TooltipContent>
              </Tooltip>
            )}
            <Button
              variant='secondary'
              size='sm'
              onClick={onSetCover}
              disabled={disabled}
              aria-label={tBulk('actionBar.setCover')}
            >
              <ImageUpIcon />
              <span className='hidden sm:inline'>{tBulk('actionBar.setCover')}</span>
            </Button>
            <Button
              variant='secondary'
              size='sm'
              onClick={onFetchCovers}
              disabled={disabled}
              aria-label={tBulk('actionBar.fetchCovers')}
            >
              <ImageIcon />
              <span className='hidden sm:inline'>{tBulk('actionBar.fetchCovers')}</span>
            </Button>
            <Button
              variant='secondary'
              size='sm'
              onClick={onMusicBrainz}
              disabled={disabled}
              aria-label={tBulk('actionBar.musicbrainz')}
            >
              <MusicBrainzIcon />
              <span className='hidden sm:inline'>{tBulk('actionBar.musicbrainz')}</span>
            </Button>
            {trashMode === 'library' && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant='destructive'
                    size='icon-sm'
                    onClick={onMoveToTrash}
                    disabled={disabled}
                    aria-label={tTrash('actions.trash')}
                  >
                    <Trash2Icon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{tTrash('actions.trash')}</TooltipContent>
              </Tooltip>
            )}
          </>
        )}
      </div>
    </div>
  )
}

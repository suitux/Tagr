'use client'

import { DownloadIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { ContextMenuItem } from '@/components/ui/context-menu'
import { useDownloadSongs } from '@/features/downloads/hooks/use-download-songs'
import { type Song } from '@/features/songs/domain'

interface SongRowDownloadItemProps {
  song: Song
}

/** Mounted only while the menu is open, like the trash items, so its hooks don't run once per table row. */
export function SongRowDownloadItem({ song }: SongRowDownloadItemProps) {
  const t = useTranslations('downloads')
  const downloadSongs = useDownloadSongs()

  return (
    <ContextMenuItem onSelect={() => downloadSongs({ mode: 'ids', songIds: [song.id] })}>
      <DownloadIcon />
      {t('actions.download')}
    </ContextMenuItem>
  )
}

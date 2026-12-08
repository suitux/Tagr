'use client'

import { toast } from 'sonner'
import { useCallback } from 'react'
import { useTranslations } from 'next-intl'
import { BULK_RESOLVE_LIMIT, type BulkTarget } from '@/features/songs/bulk-target'
import { formatFileSize } from '@/lib/formatters'
import { downloadSongs } from '../download-songs'

/**
 * Downloads the songs of a bulk target. A single song starts on its own, with nothing but the
 * browser's download to show for it; a selection may take a moment to prepare, so a toast follows it.
 */
export function useDownloadSongs() {
  const t = useTranslations('downloads')

  return useCallback(
    (target: BulkTarget) => {
      const isOneSong = target.mode === 'ids' && target.songIds.length === 1
      const toastId = isOneSong ? undefined : toast.loading(t('preparing'))

      void downloadSongs(target).then(outcome => {
        if (outcome.status === 'failed') {
          toast.error(t(`errors.${outcome.code}`, { limit: BULK_RESOLVE_LIMIT }), { id: toastId })
          return
        }

        if (toastId === undefined) return

        const { count, totalBytes } = outcome.download
        toast.success(t('started', { count, size: formatFileSize(totalBytes) }), { id: toastId })
      })
    },
    [t]
  )
}

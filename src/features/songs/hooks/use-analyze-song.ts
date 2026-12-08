'use client'

import { toast } from 'sonner'
import { useCallback } from 'react'
import { useTranslations } from 'next-intl'
import { useBulkUpdateSongs } from './use-bulk-update-songs'

export function useAnalyzeSong() {
  const t = useTranslations('analysis')
  const { mutateAsync, isPending } = useBulkUpdateSongs()

  const analyzeSong = useCallback(
    async (songId: number) => {
      const toastId = toast.loading(t('analyzingTrack'))
      try {
        const { results } = await mutateAsync({ target: { mode: 'ids', songIds: [songId] }, analyze: true })
        const result = results[0]
        if (!result) throw new Error(t('analyzeTrackError'))
        if (!result.ok) throw new Error(result.error)
        toast.success(t('analyzedTrack'), { id: toastId })
      } catch (error) {
        toast.error(t('analyzeTrackError'), {
          id: toastId,
          description: error instanceof Error ? error.message : undefined
        })
      }
    },
    [mutateAsync, t]
  )

  return { analyzeSong, isPending }
}

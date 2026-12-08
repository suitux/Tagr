'use client'

import { CalendarIcon, PlayIcon, UploadIcon, UserIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Song } from '@/features/songs/domain'
import { useDetailPanelFields } from '@/features/songs/hooks/use-detail-panel-fields'
import { formatDetailDate } from '@/lib/formatters'
import { DetailPanelRow } from './detail-panel-row/detail-panel-row'
import { DetailPanelSection } from './detail-panel-section'

interface DetailPanelStatsSectionProps {
  song: Song
}

export function DetailPanelStatsSection({ song }: DetailPanelStatsSectionProps) {
  const tSection = useTranslations('stats')
  const t = useTranslations('fields')
  const { isFieldVisible } = useDetailPanelFields()

  const showDateAdded = !!song.dateAdded && isFieldVisible('dateAdded')
  const showLastPlayed = !!song.lastPlayed && isFieldVisible('lastPlayed')
  // Only songs that came in through an upload have these two
  const showUploadedAt = !!song.uploadedAt && isFieldVisible('uploadedAt')
  const showUploadedBy = !!song.uploadedBy && isFieldVisible('uploadedBy')
  const hasContent = showDateAdded || showLastPlayed || showUploadedAt || showUploadedBy

  if (!hasContent) return null

  return (
    <DetailPanelSection title={tSection('title')}>
      {showDateAdded && (
        <DetailPanelRow
          icon={<CalendarIcon className='w-4 h-4' />}
          label={t('dateAdded')}
          value={formatDetailDate(song.dateAdded)!}
        />
      )}
      {showLastPlayed && (
        <DetailPanelRow
          icon={<PlayIcon className='w-4 h-4' />}
          label={t('lastPlayed')}
          value={formatDetailDate(song.lastPlayed)!}
        />
      )}
      {showUploadedAt && (
        <DetailPanelRow
          icon={<UploadIcon className='w-4 h-4' />}
          label={t('uploadedAt')}
          value={formatDetailDate(song.uploadedAt)!}
        />
      )}
      {showUploadedBy && (
        <DetailPanelRow icon={<UserIcon className='w-4 h-4' />} label={t('uploadedBy')} value={song.uploadedBy!} />
      )}
    </DetailPanelSection>
  )
}

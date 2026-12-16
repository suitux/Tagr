'use client'

import { Loader2Icon, Trash2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Separator } from '@/components/ui/separator'
import { useAlertDialog } from '@/contexts/alert-dialog-context'
import { canDetectNetworkType } from '@/features/player/network-info'
import { usePlaybackDiagnosticsStore } from '@/features/player/playback-diagnostics'
import {
  isStreamingQuality,
  STREAMING_QUALITIES,
  TRANSCODE_BITRATE_KBPS,
  type TranscodeCacheSummary
} from '@/features/transcoding/domain'
import { useClearTranscodeCache, useTranscodingInfo } from '@/features/transcoding/hooks/use-transcoding'
import { canPlayOpus, useStreamingQualityStore } from '@/features/transcoding/streaming-quality'
import type { UserRole } from '@/features/users/domain'
import { hasMinimumRole } from '@/features/users/lib/hasMinimumRole'
import { formatFileSize } from '@/lib/formatters'

/** Admin only: what the transcodes take on the server, and the one way to delete them. */
function TranscodeCacheSection({ cache }: { cache: TranscodeCacheSummary }) {
  const t = useTranslations('streaming.settings')
  const tCommon = useTranslations('common')
  const { confirm } = useAlertDialog()
  const { mutate, isPending } = useClearTranscodeCache()

  const handleClear = () => {
    confirm({
      title: t('clearConfirmTitle'),
      description: t('clearConfirmDescription', { count: cache.files, size: formatFileSize(cache.bytes) }),
      cancel: { label: tCommon('cancel') },
      action: {
        label: t('clearConfirmAction'),
        variant: 'destructive',
        onClick: () =>
          mutate(undefined, {
            onSuccess: () => toast.success(t('clearedToast')),
            onError: error => toast.error(error.message)
          })
      }
    })
  }

  return (
    <div className='flex flex-col gap-2'>
      <h4 className='text-sm font-medium'>{t('cacheTitle')}</h4>
      <p className='text-xs text-muted-foreground'>
        {t('cacheSummary', {
          count: cache.files,
          size: formatFileSize(cache.bytes),
          max: formatFileSize(cache.maxBytes)
        })}
      </p>
      <p className='text-xs text-muted-foreground'>{t('cacheHelp')}</p>
      <Button
        size='sm'
        variant='outline'
        className='w-fit'
        disabled={cache.files === 0 || isPending}
        onClick={handleClear}
      >
        {isPending ? <Loader2Icon className='h-4 w-4 animate-spin' /> : <Trash2Icon className='h-4 w-4' />}
        {t('clearCache')}
      </Button>
    </div>
  )
}

export function StreamingSettings() {
  const t = useTranslations('streaming.settings')
  const { data: session } = useSession()
  const { data: info, isLoading } = useTranscodingInfo()
  const quality = useStreamingQualityStore(s => s.quality)
  const setQuality = useStreamingQualityStore(s => s.setQuality)
  const diagnosticsEnabled = usePlaybackDiagnosticsStore(s => s.enabled)
  const setDiagnosticsEnabled = usePlaybackDiagnosticsStore(s => s.setEnabled)

  const isAdmin = hasMinimumRole(session?.user?.role as UserRole, 'admin')

  if (isLoading || !info) {
    return (
      <div className='flex justify-center py-8'>
        <Loader2Icon className='h-5 w-5 animate-spin text-muted-foreground' />
      </div>
    )
  }

  const browserPlaysOpus = canPlayOpus()
  const canChoose = info.status.available && browserPlaysOpus

  return (
    <div className='flex flex-col gap-4'>
      <div>
        <h3 className='text-sm font-semibold'>{t('title')}</h3>
        <p className='text-xs text-muted-foreground'>{t('description', { bitrate: TRANSCODE_BITRATE_KBPS })}</p>
      </div>

      <div className='flex flex-col gap-2'>
        <Label>{t('qualityLabel')}</Label>
        <RadioGroup
          // Where nothing can be transcoded every song is sent as it is, whatever was chosen before
          value={canChoose ? quality : 'original'}
          onValueChange={value => isStreamingQuality(value) && setQuality(value)}
          disabled={!canChoose}
          className='gap-3'
        >
          {STREAMING_QUALITIES.map(option => (
            <div key={option} className='flex items-start gap-2'>
              <RadioGroupItem id={`streaming-quality-${option}`} value={option} className='mt-0.5' />
              <div className='flex flex-col gap-0.5'>
                <Label htmlFor={`streaming-quality-${option}`}>{t(`quality.${option}.label`)}</Label>
                <p className='text-xs text-muted-foreground'>{t(`quality.${option}.description`)}</p>
              </div>
            </div>
          ))}
        </RadioGroup>

        {!info.status.available && info.status.reason && (
          <p className='text-xs text-muted-foreground'>{t(`unavailable.${info.status.reason}`)}</p>
        )}
        {info.status.available && !browserPlaysOpus && (
          <p className='text-xs text-muted-foreground'>{t('unsupportedBrowser')}</p>
        )}
        {canChoose && quality === 'auto' && !canDetectNetworkType() && (
          <p className='text-xs text-muted-foreground'>{t('autoUnsupported')}</p>
        )}
        {canChoose && quality !== 'original' && <p className='text-xs text-muted-foreground'>{t('firstPlayNote')}</p>}
      </div>

      {isAdmin && (
        <>
          <Separator />
          {info.cache && <TranscodeCacheSection cache={info.cache} />}

          <div className='flex items-start gap-2'>
            <Checkbox
              id='playback-diagnostics'
              checked={diagnosticsEnabled}
              onCheckedChange={value => setDiagnosticsEnabled(!!value)}
              className='mt-0.5'
            />
            <div className='flex flex-col gap-0.5'>
              <Label htmlFor='playback-diagnostics'>{t('diagnosticsLabel')}</Label>
              <p className='text-xs text-muted-foreground'>{t('diagnosticsHelp')}</p>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

'use client'

import { Loader2Icon, Trash2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { useState, type FormEvent } from 'react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Separator } from '@/components/ui/separator'
import { useAlertDialog } from '@/contexts/alert-dialog-context'
import { canDetectNetworkType } from '@/features/player/network-info'
import { usePlaybackDiagnosticsStore } from '@/features/player/playback-diagnostics'
import {
  BYTES_PER_GB,
  isStreamingQuality,
  isTranscodeCacheGb,
  STREAMING_QUALITIES,
  TRANSCODE_BITRATE_KBPS,
  TRANSCODE_CACHE_MAX_GB,
  TRANSCODE_CACHE_MIN_GB,
  type TranscodeCacheSummary
} from '@/features/transcoding/domain'
import {
  useClearTranscodeCache,
  useTranscodingInfo,
  useUpdateTranscodeCacheLimit
} from '@/features/transcoding/hooks/use-transcoding'
import { canPlayOpus, useStreamingQualityStore } from '@/features/transcoding/streaming-quality'
import type { UserRole } from '@/features/users/domain'
import { hasMinimumRole } from '@/features/users/lib/hasMinimumRole'
import { formatFileSize } from '@/lib/formatters'

/** Admin only: how much disk the transcodes may take. */
function TranscodeCacheLimitForm({ cache }: { cache: TranscodeCacheSummary }) {
  const t = useTranslations('streaming.settings')
  const tCommon = useTranslations('common')
  const { confirm } = useAlertDialog()
  const { mutate, isPending } = useUpdateTranscodeCacheLimit()
  // The env var is in MB, so what is set there may not be a round number of GB
  const current = String(Number((cache.maxBytes / BYTES_PER_GB).toFixed(2)))
  const [value, setValue] = useState(current)

  const maxGb = value.trim() === '' ? NaN : Number(value)
  const isValid = isTranscodeCacheGb(maxGb)

  const save = () => {
    mutate(maxGb, {
      onSuccess: () => toast.success(t('limitSavedToast')),
      onError: error => toast.error(error.message)
    })
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!isValid || value === current || isPending) return

    // A lower limit reaches back to what is already in the cache: say how much goes right now
    const excess = cache.bytes - maxGb * BYTES_PER_GB
    if (excess <= 0) return save()

    confirm({
      title: t('limitConfirmTitle'),
      description: t('limitConfirmDescription', { size: formatFileSize(Math.ceil(excess)) }),
      cancel: { label: tCommon('cancel') },
      action: { label: t('limitConfirmAction'), variant: 'destructive', onClick: save }
    })
  }

  return (
    <form className='flex flex-col gap-2' onSubmit={handleSubmit} noValidate>
      <Label htmlFor='transcode-cache-limit'>{t('limitLabel')}</Label>
      <div className='flex items-center gap-2'>
        <Input
          id='transcode-cache-limit'
          type='number'
          inputMode='decimal'
          min={TRANSCODE_CACHE_MIN_GB}
          max={TRANSCODE_CACHE_MAX_GB}
          step={0.5}
          value={value}
          onChange={event => setValue(event.target.value)}
          disabled={isPending}
          aria-invalid={!isValid}
          aria-describedby='transcode-cache-limit-help'
          className='w-28'
        />
        <Button type='submit' size='sm' disabled={!isValid || value === current || isPending}>
          {isPending && <Loader2Icon className='h-4 w-4 animate-spin' />}
          {tCommon('save')}
        </Button>
      </div>
      <p id='transcode-cache-limit-help' className='text-xs text-muted-foreground'>
        {t('limitHelp', { min: TRANSCODE_CACHE_MIN_GB, max: TRANSCODE_CACHE_MAX_GB })}
      </p>
    </form>
  )
}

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
      {/* 0 is TRANSCODE_CACHE_MAX_MB=0: turned off by whoever runs the server, not from here */}
      {cache.maxBytes > 0 && <TranscodeCacheLimitForm key={cache.maxBytes} cache={cache} />}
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

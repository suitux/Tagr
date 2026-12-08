'use client'

import { toast } from 'sonner'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { BPM_LIMITS, isBpmRange, type BpmRange } from '@/features/metadata/bpm-range'
import { api } from '@/lib/axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

const queryKey = ['analysis-settings']

function RangeForm({ settings }: { settings: BpmRange }) {
  const t = useTranslations('analysis')
  const queryClient = useQueryClient()
  const [min, setMin] = useState(String(settings.min))
  const [max, setMax] = useState(String(settings.max))
  const range = { min: Number(min), max: Number(max) }
  const valid = min.trim() !== '' && max.trim() !== '' && isBpmRange(range)
  const mutation = useMutation({
    mutationFn: async (value: BpmRange) => {
      const { data } = await api.put<{ settings: BpmRange }>('/analysis/settings', value)
      return data.settings
    },
    onSuccess: value => {
      queryClient.setQueryData(queryKey, value)
      toast.success(t('settingsSaved'))
    },
    onError: error => toast.error(error.message)
  })

  return (
    <form
      className='flex flex-col gap-4'
      onSubmit={event => {
        event.preventDefault()
        if (valid) mutation.mutate(range)
      }}
    >
      <div>
        <h3 className='text-sm font-semibold'>{t('settingsTitle')}</h3>
        <p className='text-xs text-muted-foreground'>{t('settingsDescription')}</p>
      </div>
      <div className='flex gap-4'>
        <div className='flex flex-col gap-2'>
          <Label htmlFor='bpm-min'>{t('minimumBpm')}</Label>
          <Input
            id='bpm-min'
            type='number'
            min={BPM_LIMITS.min}
            max={BPM_LIMITS.max}
            step={1}
            value={min}
            onChange={event => setMin(event.target.value)}
          />
        </div>
        <div className='flex flex-col gap-2'>
          <Label htmlFor='bpm-max'>{t('maximumBpm')}</Label>
          <Input
            id='bpm-max'
            type='number'
            min={BPM_LIMITS.min}
            max={BPM_LIMITS.max}
            step={1}
            value={max}
            onChange={event => setMax(event.target.value)}
          />
        </div>
      </div>
      {!valid && (
        <p role='alert' className='text-xs text-destructive'>
          {t('invalidRange')}
        </p>
      )}
      <Button
        type='submit'
        className='self-start'
        disabled={!valid || mutation.isPending || (range.min === settings.min && range.max === settings.max)}
      >
        {t('saveSettings')}
      </Button>
    </form>
  )
}

export function AnalysisSettings() {
  const t = useTranslations('analysis')
  const { data, isPending, error } = useQuery({
    queryKey,
    queryFn: async () => {
      const { data } = await api.get<{ settings: BpmRange }>('/analysis/settings')
      return data.settings
    }
  })
  if (isPending) return <p className='text-sm text-muted-foreground'>{t('loadingSettings')}</p>
  if (error || !data)
    return (
      <p role='alert' className='text-sm text-destructive'>
        {error?.message ?? t('settingsError')}
      </p>
    )
  return <RangeForm settings={data} />
}

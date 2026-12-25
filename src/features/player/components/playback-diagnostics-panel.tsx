'use client'

import { ChevronDownIcon, ChevronUpIcon, CopyIcon, Trash2Icon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { PlaybackSessionStats } from '@/features/player/domain'
import { usePlaybackDiagnosticsStore, type PlaybackSample } from '@/features/player/playback-diagnostics'
import { api } from '@/lib/axios'
import { formatFileSize } from '@/lib/formatters'
import { useQuery } from '@tanstack/react-query'

const SERVER_STATS_INTERVAL_MS = 3000

/** The browser keeps asking for ranges while a song plays, so the server's count is polled. */
function useServerStats(sample: PlaybackSample | undefined) {
  const setServerStats = usePlaybackDiagnosticsStore(s => s.setServerStats)
  const playId = sample?.playId
  const songId = sample?.songId

  const { data } = useQuery({
    queryKey: ['playback-diagnostics', playId, songId],
    queryFn: async () => {
      const response = await api.get<{ success: true; stats: PlaybackSessionStats | null }>('/player/diagnostics', {
        params: { play: playId, songId }
      })
      return response.data.stats
    },
    enabled: sample?.source === 'network',
    refetchInterval: SERVER_STATS_INTERVAL_MS,
    gcTime: 0
  })

  useEffect(() => {
    if (playId && data) setServerStats(playId, data)
  }, [playId, data, setServerStats])
}

function sampleBytes(sample: PlaybackSample): number | null {
  return sample.source === 'prefetch' ? sample.prefetchedBytes : (sample.server?.bytes ?? null)
}

/**
 * Per-play numbers for comparing streaming settings on a real phone: time to first sound, requests
 * and bytes. Turned on per device (Settings → Streaming, or `?debugPlayer=1`).
 */
export default function PlaybackDiagnosticsPanel() {
  const t = useTranslations('streaming.diagnostics')
  const samples = usePlaybackDiagnosticsStore(s => s.samples)
  const setEnabled = usePlaybackDiagnosticsStore(s => s.setEnabled)
  const clear = usePlaybackDiagnosticsStore(s => s.clear)
  const [collapsed, setCollapsed] = useState(false)

  useServerStats(samples[0])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(samples, null, 2))
      toast.success(t('copied'))
    } catch {
      // No clipboard outside a secure context (plain http on a LAN)
      toast.error(t('copyFailed'))
    }
  }

  return (
    <Card size='sm' className='fixed top-2 right-2 left-2 z-50 gap-2 bg-card/95 shadow-lg md:left-auto md:w-[30rem]'>
      <CardHeader className='flex items-center justify-between gap-2'>
        <CardTitle className='truncate text-xs'>
          {t('title')}
          {samples[0]?.network && <span className='ml-2 font-normal text-muted-foreground'>{samples[0].network}</span>}
        </CardTitle>
        <div className='flex shrink-0 items-center'>
          <Button variant='ghost' size='icon' className='h-6 w-6' onClick={handleCopy} aria-label={t('copy')}>
            <CopyIcon className='h-3 w-3' />
          </Button>
          <Button variant='ghost' size='icon' className='h-6 w-6' onClick={clear} aria-label={t('clear')}>
            <Trash2Icon className='h-3 w-3' />
          </Button>
          <Button
            variant='ghost'
            size='icon'
            className='h-6 w-6'
            onClick={() => setCollapsed(value => !value)}
            aria-label={collapsed ? t('expand') : t('collapse')}
          >
            {collapsed ? <ChevronDownIcon className='h-3 w-3' /> : <ChevronUpIcon className='h-3 w-3' />}
          </Button>
          <Button
            variant='ghost'
            size='icon'
            className='h-6 w-6'
            onClick={() => setEnabled(false)}
            aria-label={t('close')}
          >
            <XIcon className='h-3 w-3' />
          </Button>
        </div>
      </CardHeader>

      {!collapsed && (
        <CardContent className='max-h-56 overflow-auto px-2'>
          {samples.length === 0 ? (
            <p className='px-1 text-xs text-muted-foreground'>{t('empty')}</p>
          ) : (
            <Table className='text-[11px]'>
              <TableHeader>
                <TableRow>
                  <TableHead className='h-6 px-1'>{t('song')}</TableHead>
                  <TableHead className='h-6 px-1'>{t('source')}</TableHead>
                  <TableHead className='h-6 px-1 text-right'>{t('start')}</TableHead>
                  <TableHead className='h-6 px-1 text-right'>{t('requests')}</TableHead>
                  <TableHead className='h-6 px-1 text-right'>{t('data')}</TableHead>
                  <TableHead className='h-6 px-1 text-right'>{t('stalls')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {samples.map(sample => {
                  const bytes = sampleBytes(sample)
                  const format = sample.server?.format ?? sample.requested

                  return (
                    <TableRow key={sample.playId}>
                      <TableCell className='max-w-28 truncate p-1'>{sample.title}</TableCell>
                      <TableCell className='p-1'>
                        {sample.source === 'prefetch' ? t('prefetch') : t('network')} ·{' '}
                        {format === 'opus' ? 'Opus' : t('original')}
                      </TableCell>
                      <TableCell className='p-1 text-right tabular-nums'>
                        {sample.startMs === null ? '…' : `${sample.startMs} ms`}
                      </TableCell>
                      <TableCell className='p-1 text-right tabular-nums'>
                        {sample.source === 'prefetch' ? '—' : (sample.server?.requests ?? '…')}
                      </TableCell>
                      <TableCell className='p-1 text-right tabular-nums'>
                        {bytes === null ? '…' : formatFileSize(bytes)}
                      </TableCell>
                      <TableCell className='p-1 text-right tabular-nums'>{sample.stalls}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      )}
    </Card>
  )
}

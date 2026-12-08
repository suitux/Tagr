'use client'

import { toast } from 'sonner'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import type { BulkTarget } from '@/features/songs/bulk-target'
import { useBulkUpdateSongs } from '@/features/songs/hooks/use-bulk-update-songs'

export function SaveAnalysisDialog({
  open,
  onOpenChange,
  target
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  target: BulkTarget
}) {
  const t = useTranslations('analysis')
  const [bpm, setBpm] = useState(true)
  const [key, setKey] = useState(true)
  const [progress, setProgress] = useState('')
  const mutation = useBulkUpdateSongs()

  const save = async () => {
    try {
      const result = await mutation.mutateAsync({
        target,
        saveAnalysis: { bpm, key },
        onProgress: p => setProgress(`${p.completed} / ${p.total}`)
      })
      const saved = result.results.filter(r => r.ok && r.saved).length
      const failed = result.results.filter(r => !r.ok)
      const skipped = result.results.length - saved - failed.length
      const message = t('result', { saved, skipped, failed: failed.length })
      if (failed.length) {
        toast.error(message, {
          description: failed
            .slice(0, 3)
            .map(r => `#${r.songId}: ${'error' in r ? r.error : ''}`)
            .join('\n'),
          duration: 30000
        })
      } else {
        toast.success(message)
      }
      onOpenChange(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('saveError'))
    }
  }

  return (
    <Dialog open={open} onOpenChange={mutation.isPending ? undefined : onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('save')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        <Label className='flex items-center gap-2'>
          <Checkbox checked={bpm} onCheckedChange={v => setBpm(v === true)} disabled={mutation.isPending} />
          {t('bpm')}
        </Label>
        <Label className='flex items-center gap-2'>
          <Checkbox checked={key} onCheckedChange={v => setKey(v === true)} disabled={mutation.isPending} />
          {t('key')}
        </Label>
        {mutation.isPending && <p className='text-sm text-muted-foreground'>{progress}</p>}
        <DialogFooter>
          <Button variant='outline' onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
            {t('cancel')}
          </Button>
          <Button onClick={() => void save()} disabled={mutation.isPending || (!bpm && !key)}>
            {t('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

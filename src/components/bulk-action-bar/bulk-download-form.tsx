'use client'

import { toast } from 'sonner'
import { useRef } from 'react'
import { useTranslations } from 'next-intl'
import type { BulkTarget } from '@/features/songs/bulk-target'

export function BulkDownloadForm({ target }: { target: BulkTarget }) {
  const pending = useRef(false)
  const t = useTranslations('bulkEdit')

  const handleResponse = (frame: HTMLIFrameElement) => {
    if (!pending.current) return
    pending.current = false
    try {
      const body = frame.contentDocument?.body?.textContent
      if (!body) throw new Error(t('downloadError'))
      const result: unknown = JSON.parse(body)
      if (typeof result === 'object' && result !== null && 'error' in result && typeof result.error === 'string') {
        toast.error(result.error)
        return
      }
      throw new Error(t('downloadError'))
    } catch {
      toast.error(t('downloadError'))
    }
  }

  return (
    <>
      <form
        id='bulk-download-form'
        action='/api/songs/bulk/download'
        method='post'
        target='bulk-download-frame'
        onSubmit={() => {
          pending.current = true
        }}
      >
        <input type='hidden' name='target' value={JSON.stringify(target)} />
      </form>
      <iframe
        name='bulk-download-frame'
        title={t('download')}
        hidden
        onLoad={event => handleResponse(event.currentTarget)}
      />
    </>
  )
}

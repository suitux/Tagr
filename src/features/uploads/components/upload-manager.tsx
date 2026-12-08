'use client'

import { toast } from 'sonner'
import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { usePreventStrayFileDrops } from '@/components/ui/file-drop-zone'
import { Progress } from '@/components/ui/progress'
import { invalidateSongListings } from '@/features/songs/hooks/bulk-cache-sync'
import { useLibraryNavigation } from '@/hooks/use-library-navigation'
import { useSelectedFolder } from '@/hooks/use-selected-folder'
import { type UploadItem, useUploadStore } from '@/stores/upload-store'
import { type QueryClient, useQueryClient } from '@tanstack/react-query'

const TOAST_ID = 'song-uploads'
const RESULT_TOAST_MS = 6000
const FAILURE_TOAST_MS = 15000
const LISTED_FAILURES = 5

/** How often the listings catch up while a long batch is still going. */
const REFRESH_INTERVAL_MS = 2000

function refreshLibrary(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ['folders'] })
  invalidateSongListings(queryClient)
}

function countByStatus(items: UploadItem[]) {
  const count = { queued: 0, uploading: 0, done: 0, failed: 0, cancelled: 0 }
  for (const item of items) count[item.status]++
  return count
}

/**
 * The visible side of the upload queue: one toast with the progress of everything queued, then one
 * with the outcome. Mounted once in `AppShell` so uploads carry on while the user moves around.
 */
export function UploadManager() {
  const t = useTranslations('uploads')
  const queryClient = useQueryClient()
  const { selectedFolderId } = useSelectedFolder()
  const { navigateToFolder } = useLibraryNavigation()

  const items = useUploadStore(s => s.items)
  const cancelAll = useUploadStore(s => s.cancelAll)
  const reset = useUploadStore(s => s.reset)

  const count = countByStatus(items)
  const active = count.queued + count.uploading
  const isUploading = active > 0

  usePreventStrayFileDrops()

  // Progress while anything is left, the outcome once nothing is
  useEffect(() => {
    if (items.length === 0) return

    if (isUploading) {
      // Files that never left the browser (wrong type) would only make the bar jump
      const sent = items.filter(item => item.status !== 'failed' || item.loaded > 0)
      const totalBytes = sent.reduce((sum, item) => sum + item.size, 0)
      const loadedBytes = sent.reduce((sum, item) => sum + Math.min(item.loaded, item.size), 0)

      toast.loading(t('progress.title', { completed: items.length - active, total: items.length }), {
        id: TOAST_ID,
        description: <Progress value={totalBytes > 0 ? (loadedBytes / totalBytes) * 100 : 0} className='mt-2' />,
        duration: Infinity,
        // An `action`, not sonner's `cancel`: that one always closes the toast, and the outcome
        // that follows a cancellation reuses it.
        action: {
          label: t('actions.cancel'),
          onClick: event => {
            event.preventDefault()
            cancelAll()
          }
        }
      })
      return
    }

    const failures = items.filter(item => item.status === 'failed')
    const uploadedFolders = new Set(items.filter(item => item.status === 'done').map(item => item.folderPath))
    const [onlyFolder] = uploadedFolders.size === 1 ? [...uploadedFolders] : []

    const lines = failures
      .slice(0, LISTED_FAILURES)
      .map(failure => `${failure.fileName}: ${t(`errors.${failure.code ?? 'unknown'}`)}`)
    if (failures.length > lines.length) {
      lines.push(t('result.moreFailures', { count: failures.length - lines.length }))
    }

    const report =
      failures.length > 0
        ? count.done === 0
          ? toast.error
          : toast.warning
        : count.cancelled > 0
          ? toast.info
          : toast.success

    const title =
      failures.length > 0
        ? t('result.partial', { ok: count.done, failed: failures.length })
        : count.cancelled > 0
          ? t('result.cancelled', { count: count.done })
          : t('result.success', { count: count.done })

    report(title, {
      id: TOAST_ID,
      description: lines.length > 0 ? lines.join('\n') : undefined,
      descriptionClassName: 'whitespace-pre-line',
      action:
        onlyFolder && onlyFolder !== selectedFolderId
          ? { label: t('actions.viewFolder'), onClick: () => navigateToFolder(onlyFolder) }
          : undefined,
      duration: failures.length > 0 ? FAILURE_TOAST_MS : RESULT_TOAST_MS
    })

    refreshLibrary(queryClient)
    reset()
    // Reporting is driven by the queue alone; the rest is read at that moment
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items])

  // New songs show up while the batch is still going, without a refetch per file
  const refreshedDone = useRef(0)
  useEffect(() => {
    if (!isUploading) {
      refreshedDone.current = 0
      return
    }

    const interval = setInterval(() => {
      const done = useUploadStore.getState().items.filter(item => item.status === 'done').length
      if (done === refreshedDone.current) return
      refreshedDone.current = done
      refreshLibrary(queryClient)
    }, REFRESH_INTERVAL_MS)

    return () => clearInterval(interval)
  }, [isUploading, queryClient])

  // Closing the tab would silently drop whatever is still queued
  useEffect(() => {
    if (!isUploading) return

    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [isUploading])

  return null
}

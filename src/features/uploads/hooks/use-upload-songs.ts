'use client'

import { toast } from 'sonner'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import type { FileDropInfo } from '@/components/ui/file-drop-zone'
import type { UserRole } from '@/features/users/domain'
import { hasMinimumRole } from '@/features/users/lib/hasMinimumRole'
import { useUploadStore } from '@/stores/upload-store'

/** Uploading writes files into the music folders, so it takes the same role as editing their tags. */
export function useCanUploadSongs(): boolean {
  const { data: session } = useSession()
  return hasMinimumRole(session?.user?.role as UserRole, 'tagger')
}

/**
 * Queues files for upload into a library folder. Progress and the outcome are reported by
 * `UploadManager`, so this can be called from anywhere and the caller may unmount right after.
 */
export function useUploadSongs() {
  const t = useTranslations('uploads')
  const enqueue = useUploadStore(s => s.enqueue)

  return (folderPath: string, files: File[], info?: FileDropInfo) => {
    if (info && info.directories > 0) toast.info(t('foldersIgnored'))
    if (files.length > 0) enqueue(folderPath, files)
  }
}

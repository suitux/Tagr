'use client'

import { FileAudioIcon, Loader2Icon, RefreshCwIcon, ZapIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useScan } from '@/features/scan/hooks/use-scan'
import { ALL_SONGS_FOLDER_ID } from '@/features/songs/domain'
import { UploadSongsButton } from '@/features/uploads/components/upload-songs-button'
import { useCanUploadSongs } from '@/features/uploads/hooks/use-upload-songs'
import { useSelectedFolder } from '@/hooks/use-selected-folder'

export function MainContentEmptyFilesState() {
  const tFiles = useTranslations('files')
  const t = useTranslations('folders')
  const tUploads = useTranslations('uploads')
  const { isPending, confirmQuickScan, confirmFullScan } = useScan()
  const { selectedFolderId } = useSelectedFolder()
  const canUploadSongs = useCanUploadSongs()
  // Only a real folder can take files; this card is also what an empty "all songs" or playlist shows
  const uploadFolder =
    canUploadSongs && selectedFolderId && selectedFolderId !== ALL_SONGS_FOLDER_ID ? selectedFolderId : null

  return (
    <div className='flex flex-col items-center justify-center h-full min-h-[300px] text-center p-8'>
      <Card className='max-w-sm'>
        <CardContent className='pt-6'>
          <div className='mx-auto w-16 h-16 rounded-xl bg-muted flex items-center justify-center mb-4'>
            <FileAudioIcon className='w-8 h-8 text-muted-foreground' />
          </div>
          <p className='text-sm font-medium mb-1'>{tFiles('empty')}</p>
          <p className='text-xs text-muted-foreground mb-4'>{tFiles('emptyDescription')}</p>
          <div className='flex gap-2 justify-center'>
            <Button variant='outline' onClick={confirmQuickScan} disabled={isPending}>
              {isPending ? <Loader2Icon className='h-4 w-4 animate-spin' /> : <ZapIcon className='h-4 w-4' />}
              {t('quickScan')}
            </Button>
            <Button onClick={confirmFullScan} disabled={isPending}>
              {isPending ? <Loader2Icon className='h-4 w-4 animate-spin' /> : <RefreshCwIcon className='h-4 w-4' />}
              {t('fullScan')}
            </Button>
          </div>
          {uploadFolder && (
            <div className='mt-4 flex flex-col items-center gap-2 border-t pt-4'>
              <UploadSongsButton folderPath={uploadFolder} size='default' />
              <p className='text-xs text-muted-foreground'>{tUploads('emptyHint')}</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

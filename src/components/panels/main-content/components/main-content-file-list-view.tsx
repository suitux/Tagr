'use client'

import { MusicIcon, UploadIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { SongsTableHeader } from '@/components/panels/main-content/components/songs-table-header'
import { Badge } from '@/components/ui/badge'
import { FileDropZone } from '@/components/ui/file-drop-zone'
import { ALL_SONGS_FOLDER_ID } from '@/features/songs/domain'
import { useSongsList } from '@/features/songs/hooks/use-songs-list'
import { UploadSongsButton } from '@/features/uploads/components/upload-songs-button'
import { useCanUploadSongs, useUploadSongs } from '@/features/uploads/hooks/use-upload-songs'
import { useSelectedFolder } from '@/hooks/use-selected-folder'
import { useHomeStore } from '@/stores/home-store'
import { useActiveCustomMetadataKeys } from './columns/hooks/use-active-custom-metadata-keys'
import { SongsDataTable } from './songs-data-table'

export function MainContentFileListView() {
  const activeExtraMetadataColumns = useActiveCustomMetadataKeys()

  const tFolders = useTranslations('folders')
  const tFiles = useTranslations('files')
  const tUploads = useTranslations('uploads')

  const { selectedFolderId } = useSelectedFolder()
  const search = useHomeStore(s => s.search)
  const setSearch = useHomeStore(s => s.setSearch)
  const { totalSongs } = useSongsList()
  const isAll = selectedFolderId === ALL_SONGS_FOLDER_ID
  const folderName = isAll ? tFolders('allFolders') : selectedFolderId?.split('/').pop() || selectedFolderId

  const canUploadSongs = useCanUploadSongs()
  const upload = useUploadSongs()
  // "All songs" is every folder at once: there is nowhere in particular to put a file
  const uploadFolder = canUploadSongs && selectedFolderId && !isAll ? selectedFolderId : null

  const { songs, isLoadingSongs, isRefetching, fetchNextPage, hasNextPage, isFetchingNextPage } = useSongsList({
    metadataKeys: activeExtraMetadataColumns
  })

  return (
    <FileDropZone
      variant='overlay'
      className='flex flex-col h-full'
      disabled={!uploadFolder}
      onFiles={(files, info) => uploadFolder && upload(uploadFolder, files, info)}
      overlay={
        <>
          <div className='w-16 h-16 rounded-xl bg-primary/10 text-primary flex items-center justify-center'>
            <UploadIcon className='w-8 h-8' />
          </div>
          <p className='text-sm font-medium'>{tUploads('dropHint', { folder: folderName ?? '' })}</p>
          <p className='text-xs text-muted-foreground'>{tUploads('dropHintDescription')}</p>
        </>
      }
    >
      <SongsTableHeader
        title={folderName}
        mobileTitle={folderName}
        variant={'folder'}
        badges={
          <Badge variant='secondary' className='gap-1.5'>
            <MusicIcon className='w-3.5 h-3.5' />
            {tFolders('files', { count: totalSongs || '?' })}
          </Badge>
        }
        actions={uploadFolder && <UploadSongsButton folderPath={uploadFolder} compactOnMobile />}
        searchKey={selectedFolderId}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={tFiles('searchPlaceholder')}
      />
      <SongsDataTable
        songs={songs}
        totalSongs={totalSongs}
        isLoadingSongs={isLoadingSongs}
        isRefetching={isRefetching}
        fetchNextPage={fetchNextPage}
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
      />
    </FileDropZone>
  )
}

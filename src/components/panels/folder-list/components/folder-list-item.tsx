'use client'

import { AlertCircleIcon, FolderIcon, FolderOpenIcon, Loader2Icon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { FileDropZone } from '@/components/ui/file-drop-zone'
import { FolderContent, Subfolder } from '@/features/folders/domain'
import { useFolders } from '@/features/folders/hooks/use-folders'
import { useCanUploadSongs, useUploadSongs } from '@/features/uploads/hooks/use-upload-songs'
import { ListItem } from './list-item'

/** Hovering a closed folder with files for this long opens it, so a subfolder can be the target. */
const SPRING_LOAD_MS = 700

interface FolderListItemProps {
  folder: FolderContent
  isSelected?: boolean
  onFolderSelect?: (folderId: string | null) => void
  selectedFolderId?: string | null
  depth?: number
}

export function FolderListItem({
  folder,
  isSelected,
  onFolderSelect,
  selectedFolderId,
  depth = 0
}: FolderListItemProps) {
  const shouldAutoExpand = selectedFolderId ? selectedFolderId.startsWith(folder.folder + '/') : false
  const [isExpanded, setIsExpanded] = useState(shouldAutoExpand)
  const folderName = folder.folder.split('/').pop() || folder.folder
  const hasError = !!folder.error
  const hasSubfolders = folder.totalSubfolders > 0

  const canUploadSongs = useCanUploadSongs()
  const upload = useUploadSongs()
  const springLoadTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(springLoadTimer.current), [])

  const handleExpand = () => {
    setIsExpanded(!isExpanded)
  }

  const handleDragOverChange = (isDragOver: boolean) => {
    clearTimeout(springLoadTimer.current)
    if (isDragOver && hasSubfolders && !isExpanded) {
      springLoadTimer.current = setTimeout(() => setIsExpanded(true), SPRING_LOAD_MS)
    }
  }

  const handleFolderSelect = (folderPath: string) => {
    onFolderSelect?.(folderPath)
    if (!isExpanded) handleExpand()
  }

  const folderIcon = hasError ? (
    <AlertCircleIcon className='w-5 h-5 text-destructive' />
  ) : isExpanded || isSelected ? (
    <FolderOpenIcon className='w-5 h-5' />
  ) : (
    <FolderIcon className='w-5 h-5' />
  )

  return (
    <div>
      <FileDropZone
        variant='ring'
        disabled={!canUploadSongs || hasError}
        onFiles={(files, info) => upload(folder.folder, files, info)}
        onDragOverChange={handleDragOverChange}
      >
        <ListItem
          isSelected={isSelected}
          isExpanded={isExpanded}
          hasExpandButton={hasSubfolders}
          onToggleExpand={handleExpand}
          onClick={() => handleFolderSelect(folder.folder)}
          icon={folderIcon}
          label={folderName}
          fileCount={folder.totalFiles}
          subfolderCount={folder.totalSubfolders}
          depth={depth}
          className={hasError ? 'opacity-70' : undefined}
        />
      </FileDropZone>

      {/* Subfolders */}
      {isExpanded && hasSubfolders && (
        <div className='relative'>
          <div
            className='absolute left-0 top-0 bottom-0 w-px bg-border'
            style={{ marginLeft: `${20 + depth * 16}px` }}
          />
          {folder.subfolders.map(subfolder => (
            <FolderListSubfolderItem
              key={subfolder.path}
              subfolder={subfolder}
              depth={depth + 1}
              selectedFolderId={selectedFolderId}
              onFolderSelect={onFolderSelect}
            />
          ))}
        </div>
      )}
    </div>
  )
}

interface FolderListSubfolderItemProps {
  subfolder: Subfolder
  depth: number
  selectedFolderId?: string | null
  onFolderSelect?: (folderId: string | null) => void
}

function FolderListSubfolderItem({ subfolder, depth, selectedFolderId, onFolderSelect }: FolderListSubfolderItemProps) {
  const { data, isLoading } = useFolders(subfolder.path)

  if (isLoading) {
    return (
      <div className='flex items-center gap-2 px-3 py-2' style={{ paddingLeft: `${12 + depth * 16}px` }}>
        <div className='w-5 h-5' />
        <Loader2Icon className='w-4 h-4 animate-spin text-muted-foreground' />
        <span className='text-sm text-muted-foreground'>{subfolder.name}</span>
      </div>
    )
  }

  const folderContent = data?.folders[0]

  if (!folderContent) {
    return null
  }

  return (
    <FolderListItem
      folder={folderContent}
      depth={depth}
      isSelected={selectedFolderId === folderContent.folder}
      selectedFolderId={selectedFolderId}
      onFolderSelect={onFolderSelect}
    />
  )
}

'use client'

import { MUSIC_EXTENSIONS } from 'audiotagr/tags'
import { UploadIcon } from 'lucide-react'
import { useRef } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useUploadSongs } from '../hooks/use-upload-songs'

const ACCEPTED_FILES = MUSIC_EXTENSIONS.join(',')

interface UploadSongsButtonProps extends Pick<React.ComponentProps<typeof Button>, 'variant' | 'size' | 'className'> {
  /** The library folder the picked files are uploaded into. */
  folderPath: string
  /** Icon only below `md`, where the header has no room for the label. */
  compactOnMobile?: boolean
}

export function UploadSongsButton({
  folderPath,
  compactOnMobile = false,
  variant = 'outline',
  size = 'sm',
  className
}: UploadSongsButtonProps) {
  const t = useTranslations('uploads')
  const upload = useUploadSongs()
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <>
      {/* Not a Shadcn primitive: only a native file input can open the system file picker. It stays
          out of sight and out of the tab order; the Button below is what the user operates. */}
      <input
        ref={inputRef}
        type='file'
        multiple
        accept={ACCEPTED_FILES}
        className='sr-only'
        tabIndex={-1}
        aria-hidden='true'
        onChange={event => {
          upload(folderPath, Array.from(event.target.files ?? []))
          // Otherwise picking the same file again would not fire a change
          event.target.value = ''
        }}
      />
      <Button
        variant={variant}
        size={size}
        className={className}
        aria-label={t('actions.upload')}
        onClick={() => inputRef.current?.click()}
      >
        <UploadIcon />
        <span className={cn(compactOnMobile && 'hidden md:inline')}>{t('actions.upload')}</span>
      </Button>
    </>
  )
}

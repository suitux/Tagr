'use client'

import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import * as React from 'react'
import { cn } from '@/lib/utils'

const fileDropZoneVariants = cva('', {
  variants: {
    variant: {
      /** No styling of its own: style the child through `data-[drag-over]`. */
      plain: '',
      /** For rows and other compact targets. An outline, so it shows above whatever the row paints. */
      ring: 'rounded-md transition-colors data-[drag-over]:bg-primary/10 data-[drag-over]:outline-2 data-[drag-over]:-outline-offset-2 data-[drag-over]:outline-primary',
      /** For whole panels: covers the zone with `overlay` while files hover it. */
      overlay: 'relative'
    }
  },
  defaultVariants: {
    variant: 'plain'
  }
})

export interface FileDropInfo {
  /** Folders that were dropped along with the files; a browser cannot hand those over as files. */
  directories: number
}

interface FileDropZoneProps
  extends Omit<React.ComponentProps<'div'>, 'onDrop'>, VariantProps<typeof fileDropZoneVariants> {
  onFiles: (files: File[], info: FileDropInfo) => void
  /** Called when files start or stop hovering the zone, e.g. to expand what is underneath. */
  onDragOverChange?: (isDragOver: boolean) => void
  disabled?: boolean
  /** Merge onto the child instead of rendering a `div`. Not available with the `overlay` variant. */
  asChild?: boolean
  /** What the `overlay` variant shows while files hover the zone. */
  overlay?: React.ReactNode
}

function isFileDrag(event: { dataTransfer: DataTransfer | null }): boolean {
  return !!event.dataTransfer && Array.from(event.dataTransfer.types).includes('Files')
}

/** Has to run inside the drop handler: the browser empties `dataTransfer` once it returns. */
function readDroppedFiles(dataTransfer: DataTransfer): { files: File[]; directories: number } {
  const items = Array.from(dataTransfer.items ?? [])
  if (items.length === 0) return { files: Array.from(dataTransfer.files), directories: 0 }

  const files: File[] = []
  let directories = 0

  for (const item of items) {
    if (item.kind !== 'file') continue
    if (item.webkitGetAsEntry?.()?.isDirectory) {
      directories++
      continue
    }
    const file = item.getAsFile()
    if (file) files.push(file)
  }

  return { files, directories }
}

/**
 * A drop target for files dragged in from the desktop, built on the native drag events. It knows
 * nothing about what the files are for: filter and report them in `onFiles`.
 *
 * While files hover it the element carries `data-drag-over`, which is what the variants (and any
 * extra classes) style.
 */
function FileDropZone({
  className,
  variant = 'plain',
  asChild = false,
  disabled = false,
  overlay,
  onFiles,
  onDragOverChange,
  onDragEnter,
  onDragOver,
  onDragLeave,
  children,
  ...props
}: FileDropZoneProps) {
  const [isDragOver, setIsDragOver] = React.useState(false)
  // dragenter/dragleave fire for every child the pointer crosses, so only the count says "still inside"
  const depth = React.useRef(0)

  const setDragOver = (next: boolean) => {
    if (next === isDragOver) return
    setIsDragOver(next)
    onDragOverChange?.(next)
  }

  const reset = () => {
    depth.current = 0
    setDragOver(false)
  }

  /** Disabled half way through a drag: the leave events it would need are no longer counted. */
  const ignore = (event: { dataTransfer: DataTransfer | null }): boolean => {
    if (disabled) reset()
    return disabled || !isFileDrag(event)
  }

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    onDragEnter?.(event)
    if (ignore(event)) return
    event.preventDefault()
    depth.current += 1
    setDragOver(true)
  }

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    onDragOver?.(event)
    if (ignore(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    onDragLeave?.(event)
    if (ignore(event)) return
    depth.current = Math.max(0, depth.current - 1)
    if (depth.current === 0) setDragOver(false)
  }

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    if (ignore(event)) return
    event.preventDefault()
    reset()

    const { files, directories } = readDroppedFiles(event.dataTransfer)
    if (files.length > 0 || directories > 0) onFiles(files, { directories })
  }

  const Comp = asChild ? Slot.Root : 'div'

  return (
    <Comp
      data-slot='file-drop-zone'
      data-drag-over={(isDragOver && !disabled) || undefined}
      className={cn(fileDropZoneVariants({ variant }), className)}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      {...props}
    >
      {asChild || variant !== 'overlay' ? (
        children
      ) : (
        <>
          {children}
          {isDragOver && !disabled && (
            <div
              data-slot='file-drop-zone-overlay'
              className='pointer-events-none absolute inset-2 z-30 flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-primary bg-background/80 p-6 text-center backdrop-blur-sm animate-in fade-in-0 duration-150'
            >
              {overlay}
            </div>
          )}
        </>
      )}
    </Comp>
  )
}

/**
 * Stops the browser from navigating to a file dropped outside every `FileDropZone`, which would
 * throw the app away. Mount it once, near the root.
 */
function usePreventStrayFileDrops() {
  React.useEffect(() => {
    const handleDragOver = (event: DragEvent) => {
      // A zone that takes the drop has already called preventDefault by the time this runs
      if (!isFileDrag(event) || event.defaultPrevented) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
    }

    const handleDrop = (event: DragEvent) => {
      if (!isFileDrag(event) || event.defaultPrevented) return
      event.preventDefault()
    }

    window.addEventListener('dragover', handleDragOver)
    window.addEventListener('drop', handleDrop)
    return () => {
      window.removeEventListener('dragover', handleDragOver)
      window.removeEventListener('drop', handleDrop)
    }
  }, [])
}

export { FileDropZone, fileDropZoneVariants, usePreventStrayFileDrops }

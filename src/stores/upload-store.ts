import { isMusicFile } from 'audiotagr/tags'
import { create } from 'zustand'
import type { UploadErrorCode } from '@/features/uploads/domain'
import { uploadSong } from '@/features/uploads/upload-song'

/** Enough to keep a slow file from holding the rest, few enough not to hammer a NAS disk. */
const MAX_CONCURRENT_UPLOADS = 3

/** Progress events arrive many times a second; the toast does not need them all. */
const PROGRESS_UPDATE_MS = 150

export type UploadStatus = 'queued' | 'uploading' | 'done' | 'failed' | 'cancelled'

export interface UploadItem {
  id: number
  fileName: string
  folderPath: string
  size: number
  /** Bytes sent so far. */
  loaded: number
  status: UploadStatus
  /** Why it failed; only with `status: 'failed'`. */
  code?: UploadErrorCode
}

interface UploadState {
  /** Everything queued since the queue was last idle; cleared with `reset` once the outcome is reported. */
  items: UploadItem[]
  /** Adds files to the queue and starts on them; files that are not audio fail on the spot. */
  enqueue: (folderPath: string, files: File[]) => void
  /** Stops what is uploading and drops what is waiting. What already made it stays in the library. */
  cancelAll: () => void
  reset: () => void
}

// Outside the state: neither is serialisable nor something a component should render from
const files = new Map<number, File>()
const controllers = new Map<number, AbortController>()
let nextId = 1

export const useUploadStore = create<UploadState>((set, get) => {
  const patch = (id: number, changes: Partial<UploadItem>) =>
    set(state => ({ items: state.items.map(item => (item.id === id ? { ...item, ...changes } : item)) }))

  const start = async (item: UploadItem) => {
    const file = files.get(item.id)
    if (!file) return

    const controller = new AbortController()
    controllers.set(item.id, controller)
    patch(item.id, { status: 'uploading' })

    let lastUpdate = 0
    const outcome = await uploadSong({
      file,
      folderPath: item.folderPath,
      signal: controller.signal,
      onProgress: loaded => {
        const now = Date.now()
        if (now - lastUpdate < PROGRESS_UPDATE_MS) return
        lastUpdate = now
        patch(item.id, { loaded })
      }
    })

    controllers.delete(item.id)
    files.delete(item.id)

    if (outcome.status === 'done') patch(item.id, { status: 'done', loaded: item.size })
    else if (outcome.status === 'cancelled') patch(item.id, { status: 'cancelled' })
    else patch(item.id, { status: 'failed', code: outcome.code })

    pump()
  }

  const pump = () => {
    const { items } = get()
    const free = MAX_CONCURRENT_UPLOADS - items.filter(item => item.status === 'uploading').length
    if (free <= 0) return

    for (const item of items.filter(item => item.status === 'queued').slice(0, free)) {
      void start(item)
    }
  }

  return {
    items: [],

    enqueue: (folderPath, newFiles) => {
      const added = newFiles.map((file): UploadItem => {
        const id = nextId++
        const supported = isMusicFile(file.name)
        if (supported) files.set(id, file)

        return {
          id,
          fileName: file.name,
          folderPath,
          size: file.size,
          loaded: 0,
          status: supported ? 'queued' : 'failed',
          code: supported ? undefined : 'unsupportedType'
        }
      })

      set(state => ({ items: [...state.items, ...added] }))
      pump()
    },

    cancelAll: () => {
      set(state => ({
        items: state.items.map(item => (item.status === 'queued' ? { ...item, status: 'cancelled' } : item))
      }))
      for (const item of get().items) {
        if (item.status === 'cancelled') files.delete(item.id)
      }
      for (const controller of controllers.values()) controller.abort()
    },

    reset: () => {
      if (get().items.some(item => item.status === 'queued' || item.status === 'uploading')) return
      set({ items: [] })
    }
  }
})

import { runUploadsMaintenance } from './uploads.service'

/** Soon after boot: what a crash left half-written is from before this process started. */
const UPLOADS_INITIAL_DELAY_MS = 60 * 1000
const UPLOADS_INTERVAL_MS = 24 * 60 * 60 * 1000

const globalForUploads = globalThis as unknown as { uploadsSchedulerStarted?: boolean }

/**
 * Clears stale partial uploads once a day. Idempotent: register() can run
 * more than once per process.
 */
export function startUploadsScheduler(): void {
  if (globalForUploads.uploadsSchedulerStarted) return
  globalForUploads.uploadsSchedulerStarted = true

  const initialTimer = setTimeout(() => {
    void runUploadsMaintenance()
    setInterval(() => void runUploadsMaintenance(), UPLOADS_INTERVAL_MS).unref()
  }, UPLOADS_INITIAL_DELAY_MS)
  initialTimer.unref()
}

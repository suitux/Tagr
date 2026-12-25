import { runTranscodeMaintenance } from './transcode.service'

/** Soon after boot: partial files from before a crash are from before this process started. */
const TRANSCODE_INITIAL_DELAY_MS = 2 * 60 * 1000
const TRANSCODE_INTERVAL_MS = 24 * 60 * 60 * 1000

const globalForTranscoding = globalThis as unknown as { transcodeSchedulerStarted?: boolean }

/**
 * Tidies the transcode cache once a day. Idempotent: register() can run more than once per process.
 */
export function startTranscodeScheduler(): void {
  if (globalForTranscoding.transcodeSchedulerStarted) return
  globalForTranscoding.transcodeSchedulerStarted = true

  const initialTimer = setTimeout(() => {
    void runTranscodeMaintenance()
    setInterval(() => void runTranscodeMaintenance(), TRANSCODE_INTERVAL_MS).unref()
  }, TRANSCODE_INITIAL_DELAY_MS)
  initialTimer.unref()
}

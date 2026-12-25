import { spawn, type ChildProcess } from 'child_process'
import fs from 'fs'
import { getAppProperty, setAppProperty } from '@/features/config/app-properties.repository'
import { SEVEN_DAYS_MS } from '@/lib/date'
import {
  TRANSCODE_BITRATE_KBPS,
  TRANSCODE_CACHE_MAX_GB_KEY,
  type TranscodeCacheSummary,
  type TranscodingStatus
} from './domain'
import {
  enforceCacheLimit,
  getCacheSummary,
  getTranscodeCacheDir,
  isTranscodingDisabled,
  removeAllCacheFiles,
  removeStalePartials,
  touchCacheFile,
  transcodeCacheKey,
  transcodeCachePath,
  transcodePartialPath,
  type TranscodeSource
} from './transcode-cache'

/** Last time a transcode was served, as an ISO date; feeds `features.transcoding` in the insights report. */
export const TRANSCODING_LAST_USED_KEY = 'transcodingLastUsedAt'

/** A transcode takes one core for a few seconds; two leave room for the rest of the server. */
const MAX_CONCURRENT_TRANSCODES = 2
/** Far beyond what any song needs: only there so a stuck ffmpeg cannot hold a slot forever. */
const TRANSCODE_TIMEOUT_MS = 10 * 60 * 1000
/** Transcodes nobody is waiting for that may queue up; past that the oldest are dropped, see `acquireSlot`. */
const MAX_QUEUED_BACKGROUND = 4
const STALE_PARTIAL_MS = 60 * 60 * 1000
/** A failure may be the file (never works) or the moment (disk full), so it is retried, but not at once. */
const FAILURE_RETRY_MS = 60 * 60 * 1000

interface TranscodeJob {
  /** Someone is waiting for the result, rather than it being made for the next time. */
  urgent: boolean
  promise: Promise<string | null>
}

interface QueuedTranscode {
  job: TranscodeJob
  start: () => void
  drop: () => void
}

interface TranscodeState {
  /** In flight by cache key, so everyone asking for the same song waits on the same ffmpeg. */
  jobs: Map<string, TranscodeJob>
  running: number
  waiting: QueuedTranscode[]
  children: Set<ChildProcess>
  /** When ffmpeg last failed on a source, by cache key: it is not asked again on every play. */
  failed: Map<string, number>
  /** Bumped when the cache is cleared, which cancels what was still queued. */
  generation: number
  /** Set while the cache is being cleared; settles when the folder is empty and can be written to again. */
  clearing?: Promise<void>
  encoderCheck?: Promise<boolean>
  /** Day (UTC) the "last used" row was last written, so it is written once a day. */
  lastUsedDay?: string
}

const globalForTranscoding = globalThis as unknown as { __transcoding?: TranscodeState }

function getState(): TranscodeState {
  return (globalForTranscoding.__transcoding ??= {
    jobs: new Map(),
    running: 0,
    waiting: [],
    children: new Set(),
    failed: new Map(),
    generation: 0
  })
}

/** Whether the server has an ffmpeg that can encode Opus. Asked once per process. */
function hasOpusEncoder(): Promise<boolean> {
  const state = getState()

  state.encoderCheck ??= new Promise<boolean>(resolve => {
    const child = spawn('ffmpeg', ['-hide_banner', '-encoders'], { stdio: ['ignore', 'pipe', 'ignore'] })
    let stdout = ''

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString()
    })
    child.on('error', () => resolve(false))
    child.on('close', code => resolve(code === 0 && /\blibopus\b/.test(stdout)))
  })

  return state.encoderCheck
}

export async function getTranscodingStatus(): Promise<TranscodingStatus> {
  if (isTranscodingDisabled()) return { available: false, reason: 'disabled' }
  if (!(await hasOpusEncoder())) return { available: false, reason: 'ffmpegMissing' }
  return { available: true, reason: null }
}

/** The transcode of `source` if it is already on disk. A hit counts as a use: it moves the file to the back of the eviction line. */
export async function findCachedTranscode(source: TranscodeSource): Promise<string | null> {
  const cachePath = transcodeCachePath(transcodeCacheKey(source))
  const stat = await fs.promises.stat(cachePath).catch(() => null)
  if (!stat?.isFile() || stat.size === 0) return null

  // Awaited, so an eviction that has not listed the files yet sees it as just used
  await touchCacheFile(cachePath)
  return cachePath
}

function ffmpegArgs(source: TranscodeSource, channels: number | null, outputPath: string): string[] {
  return [
    '-v',
    'error',
    '-nostdin',
    // Without it ffmpeg exits 0 when the file cannot be read to its end (a network share that drops),
    // and half a song would be cached as the whole one. A damaged file fails too: it is sent as it is
    '-xerror',
    '-y',
    '-i',
    source.filePath,
    // The first audio stream only: no cover art, no tags (the UI has both from the database)
    '-map',
    '0:a:0',
    '-vn',
    '-sn',
    '-dn',
    '-map_metadata',
    '-1',
    '-map_chapters',
    '-1',
    // Surround layouts libopus has no mapping for would fail; a phone plays stereo anyway
    ...(channels !== null && channels > 2 ? ['-ac', '2'] : []),
    '-c:a',
    'libopus',
    '-b:a',
    `${TRANSCODE_BITRATE_KBPS}k`,
    '-vbr',
    'on',
    '-application',
    'audio',
    // Same input, same bytes: a transcode that had to be made again mid-play continues where it was
    '-fflags',
    '+bitexact',
    '-flags:a',
    '+bitexact',
    '-f',
    'ogg',
    outputPath
  ]
}

function runFfmpeg(args: string[]): Promise<void> {
  const state = getState()

  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] })
    state.children.add(child)

    let stderr = ''
    const timeout = setTimeout(() => child.kill('SIGKILL'), TRANSCODE_TIMEOUT_MS)

    child.stderr.on('data', (chunk: Buffer) => {
      // Keep the tail only: stderr has to be drained or ffmpeg blocks on a full pipe
      stderr = (stderr + chunk.toString()).slice(-2048)
    })

    const finish = (error?: Error) => {
      clearTimeout(timeout)
      state.children.delete(child)
      if (error) reject(error)
      else resolve()
    }

    child.on('error', finish)
    child.on('close', (code, signal) => {
      if (code === 0) return finish()
      finish(
        new Error(
          `ffmpeg ${signal ? `killed (${signal})` : `exited with code ${code}`}${stderr ? `: ${stderr.trim()}` : ''}`
        )
      )
    })
  })
}

/**
 * Waits for one of the transcode slots; resolves to a function that gives it back, or to null when
 * the job was dropped from the queue.
 *
 * What someone is waiting for goes first. The rest is made for the next time those songs are played,
 * so it is only worth so much: someone skipping through an album asks for every song in it, and the
 * oldest of those make room for the ones after them.
 */
function acquireSlot(job: TranscodeJob): Promise<(() => void) | null> {
  const state = getState()

  const release = () => {
    state.running--
    const urgent = state.waiting.findIndex(queued => queued.job.urgent)
    state.waiting.splice(Math.max(urgent, 0), 1)[0]?.start()
  }

  if (state.running < MAX_CONCURRENT_TRANSCODES) {
    state.running++
    return Promise.resolve(release)
  }

  return new Promise(resolve => {
    state.waiting.push({
      job,
      start: () => {
        state.running++
        resolve(release)
      },
      drop: () => resolve(null)
    })

    const background = state.waiting.filter(queued => !queued.job.urgent)
    if (background.length > MAX_QUEUED_BACKGROUND) {
      const [oldest] = background
      state.waiting.splice(state.waiting.indexOf(oldest), 1)
      oldest.drop()
    }
  })
}

async function transcode(
  source: TranscodeSource,
  channels: number | null,
  key: string,
  job: TranscodeJob
): Promise<string | null> {
  const state = getState()
  // A clear deletes everything in the folder, the file this would be writing included: a transcode
  // asked for meanwhile starts once it is done, instead of failing and being marked as a bad file
  while (state.clearing) await state.clearing

  const generation = state.generation
  const release = await acquireSlot(job)
  // Not a failure: it is made the next time someone asks for it
  if (!release) return null

  const cachePath = transcodeCachePath(key)
  const partialPath = transcodePartialPath(key)

  try {
    // The cache was cleared while this one waited for its turn
    if (state.generation !== generation) return null

    await fs.promises.mkdir(getTranscodeCacheDir(), { recursive: true })
    await runFfmpeg(ffmpegArgs(source, channels, partialPath))

    if (state.generation !== generation) return null

    await fs.promises.rename(partialPath, cachePath)
    await enforceCacheLimit()
    return cachePath
  } catch (error) {
    // Killed on purpose by a cache clear: not a file ffmpeg cannot handle
    if (state.generation === generation) {
      state.failed.set(key, Date.now())
      console.warn(`Could not transcode "${source.filePath}":`, error instanceof Error ? error.message : error)
    }
    return null
  } finally {
    await fs.promises.rm(partialPath, { force: true }).catch(() => undefined)
    release()
  }
}

/**
 * The path of `source`'s transcode, making it first if needed. Null when it cannot be had (ffmpeg
 * failed, disk full, cache cleared meanwhile): the caller serves the original instead, a transcode
 * is never a reason for a song not to play.
 *
 * `background`: nobody waits for the result. It lets the others go first, and may be dropped.
 */
export async function ensureTranscoded(
  source: TranscodeSource,
  channels: number | null,
  { background = false }: { background?: boolean } = {}
): Promise<string | null> {
  const cached = await findCachedTranscode(source)
  if (cached) return cached

  const state = getState()
  const key = transcodeCacheKey(source)
  const failedAt = state.failed.get(key)
  if (failedAt !== undefined && Date.now() - failedAt < FAILURE_RETRY_MS) return null

  let job = state.jobs.get(key)
  if (!job) {
    job = { urgent: !background, promise: Promise.resolve(null) }
    job.promise = transcode(source, channels, key, job).finally(() => state.jobs.delete(key))
    state.jobs.set(key, job)
  } else if (!background) {
    // Queued for later, and now someone is waiting for it
    job.urgent = true
  }

  return job.promise
}

/** Stops what is being transcoded and empties the cache folder. Only an admin asks for this. */
export async function clearTranscodeCache(): Promise<TranscodeCacheSummary> {
  const state = getState()

  // Asked twice at once: the second waits for the first, the folder ends up empty either way
  if (state.clearing) {
    await state.clearing
    return getCacheSummary()
  }

  let cleared!: () => void
  state.clearing = new Promise<void>(resolve => {
    cleared = resolve
  })

  try {
    state.generation++
    state.failed.clear()

    for (const child of state.children) child.kill('SIGKILL')
    // Let the killed jobs settle, so none of them renames a file into place after the sweep.
    // No await between setting `clearing` and this list: a job that is waiting for the clear to
    // finish can never be in it, which would have each wait for the other.
    await Promise.allSettled([...state.jobs.values()].map(job => job.promise))

    await removeAllCacheFiles()
  } finally {
    state.clearing = undefined
    cleared()
  }

  return getCacheSummary()
}

export { getCacheSummary as getTranscodeCacheSummary }

/** Sets how much disk the cache may take. A lower limit applies right away. Only an admin asks for this. */
export async function setTranscodeCacheMaxGb(maxGb: number): Promise<TranscodeCacheSummary> {
  await setAppProperty(TRANSCODE_CACHE_MAX_GB_KEY, String(maxGb))
  // Turned off: what is on disk stays until an admin clears it
  if (!isTranscodingDisabled()) await enforceCacheLimit()
  return getCacheSummary()
}

/** Daily: keeps the cache under its limit (it may have been lowered) and drops abandoned partial files. */
export async function runTranscodeMaintenance(): Promise<void> {
  try {
    await removeStalePartials(STALE_PARTIAL_MS)
    // Turned off: what is on disk stays until an admin clears it
    if (!isTranscodingDisabled()) await enforceCacheLimit()
  } catch (error) {
    console.error('Transcode cache maintenance failed:', error)
  }
}

/**
 * Remembers that a transcode was served today. The streaming setting lives in each browser, so
 * serving one is the only moment the server learns that this instance uses transcoding.
 */
export function markTranscodingUsed(now = new Date()): void {
  const state = getState()
  const day = now.toISOString().slice(0, 10)
  if (state.lastUsedDay === day) return

  state.lastUsedDay = day
  void setAppProperty(TRANSCODING_LAST_USED_KEY, now.toISOString()).catch(error => {
    state.lastUsedDay = undefined
    console.warn('Could not record transcoding use:', error instanceof Error ? error.message : error)
  })
}

/** Whether any device was served a transcode in the last 7 days. */
export async function isTranscodingInUse(now = Date.now()): Promise<boolean> {
  const lastUsedAt = await getAppProperty(TRANSCODING_LAST_USED_KEY)
  if (!lastUsedAt) return false

  const lastUsed = Date.parse(lastUsedAt)
  return Number.isFinite(lastUsed) && now - lastUsed < SEVEN_DAYS_MS
}

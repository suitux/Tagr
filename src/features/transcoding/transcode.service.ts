import { spawn, type ChildProcess } from 'child_process'
import fs from 'fs'
import { getAppProperty, setAppProperty } from '@/features/config/app-properties.repository'
import { SEVEN_DAYS_MS } from '@/lib/date'
import { TRANSCODE_BITRATE_KBPS, type TranscodeCacheSummary, type TranscodingStatus } from './domain'
import {
  enforceCacheLimit,
  getCacheSummary,
  getTranscodeCacheDir,
  getTranscodeCacheMaxBytes,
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
const STALE_PARTIAL_MS = 60 * 60 * 1000
/** A failure may be the file (never works) or the moment (disk full), so it is retried, but not at once. */
const FAILURE_RETRY_MS = 60 * 60 * 1000

interface TranscodeState {
  /** In flight by cache key, so everyone asking for the same song waits on the same ffmpeg. */
  jobs: Map<string, Promise<string | null>>
  running: number
  waiting: Array<() => void>
  children: Set<ChildProcess>
  /** When ffmpeg last failed on a source, by cache key: it is not asked again on every play. */
  failed: Map<string, number>
  /** Bumped when the cache is cleared, which cancels what was still queued. */
  generation: number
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
  if (getTranscodeCacheMaxBytes() === 0) return { available: false, reason: 'disabled' }
  if (!(await hasOpusEncoder())) return { available: false, reason: 'ffmpegMissing' }
  return { available: true, reason: null }
}

/** The transcode of `source` if it is already on disk. A hit counts as a use: it moves the file to the back of the eviction line. */
export async function findCachedTranscode(source: TranscodeSource): Promise<string | null> {
  const cachePath = transcodeCachePath(transcodeCacheKey(source))
  const stat = await fs.promises.stat(cachePath).catch(() => null)
  if (!stat?.isFile() || stat.size === 0) return null

  void touchCacheFile(cachePath)
  return cachePath
}

function ffmpegArgs(source: TranscodeSource, channels: number | null, outputPath: string): string[] {
  return [
    '-v',
    'error',
    '-nostdin',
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

/** Waits for one of the transcode slots; resolves to a function that gives it back. */
function acquireSlot(): Promise<() => void> {
  const state = getState()

  const release = () => {
    state.running--
    state.waiting.shift()?.()
  }

  if (state.running < MAX_CONCURRENT_TRANSCODES) {
    state.running++
    return Promise.resolve(release)
  }

  return new Promise(resolve => {
    state.waiting.push(() => {
      state.running++
      resolve(release)
    })
  })
}

async function transcode(source: TranscodeSource, channels: number | null, key: string): Promise<string | null> {
  const state = getState()
  const generation = state.generation
  const release = await acquireSlot()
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
 */
export async function ensureTranscoded(source: TranscodeSource, channels: number | null): Promise<string | null> {
  const cached = await findCachedTranscode(source)
  if (cached) return cached

  const state = getState()
  const key = transcodeCacheKey(source)
  const failedAt = state.failed.get(key)
  if (failedAt !== undefined && Date.now() - failedAt < FAILURE_RETRY_MS) return null

  let job = state.jobs.get(key)
  if (!job) {
    job = transcode(source, channels, key).finally(() => state.jobs.delete(key))
    state.jobs.set(key, job)
  }

  return job
}

/** Stops what is being transcoded and empties the cache folder. Only an admin asks for this. */
export async function clearTranscodeCache(): Promise<TranscodeCacheSummary> {
  const state = getState()
  state.generation++
  state.failed.clear()

  for (const child of state.children) child.kill('SIGKILL')
  // Let the killed jobs settle, so none of them renames a file into place after the sweep
  await Promise.allSettled([...state.jobs.values()])

  await removeAllCacheFiles()
  return getCacheSummary()
}

export { getCacheSummary as getTranscodeCacheSummary }

/** Daily: keeps the cache under its limit (it may have been lowered) and drops abandoned partial files. */
export async function runTranscodeMaintenance(): Promise<void> {
  try {
    await removeStalePartials(STALE_PARTIAL_MS)
    // Turned off: what is on disk stays until an admin clears it
    if (getTranscodeCacheMaxBytes() > 0) await enforceCacheLimit()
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

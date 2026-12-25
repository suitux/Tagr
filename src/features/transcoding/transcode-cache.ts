import { createHash } from 'crypto'
import fs from 'fs'
import path from 'path'
import { getAppProperty } from '@/features/config/app-properties.repository'
import {
  BYTES_PER_GB,
  DEFAULT_TRANSCODE_CACHE_MAX_MB,
  isTranscodeCacheGb,
  TRANSCODE_BITRATE_KBPS,
  TRANSCODE_CACHE_MAX_GB_KEY,
  type TranscodeCacheSummary
} from './domain'

const CACHE_FOLDER_NAME = 'transcodes'
const CACHE_EXTENSION = '.opus'
const PARTIAL_EXTENSION = '.part'
/** Bumped whenever the ffmpeg arguments change, so files made with the old ones stop being served. */
const PROFILE = `opus-${TRANSCODE_BITRATE_KBPS}-v2`

export interface TranscodeSource {
  filePath: string
  size: number
  mtimeMs: number
}

export interface CacheEntry {
  path: string
  size: number
  /** Last time the file was served: it is touched on every hit. */
  mtimeMs: number
}

/** Next to the database, which is the one place a Tagr install is known to be able to write to. */
export function getTranscodeCacheDir(): string {
  const databaseFile = (process.env.DATABASE_URL || 'file:./data/tagr.db').replace(/^file:/, '').split('?')[0]
  return path.resolve(path.dirname(databaseFile), CACHE_FOLDER_NAME)
}

let warnedAboutMaxBytes: string | undefined

/** `TRANSCODE_CACHE_MAX_MB`, in bytes: the limit until an admin sets one. */
function getEnvCacheMaxBytes(): number {
  const raw = process.env.TRANSCODE_CACHE_MAX_MB?.trim()
  const megabytes = raw ? Number(raw) : DEFAULT_TRANSCODE_CACHE_MAX_MB

  if (!Number.isFinite(megabytes) || megabytes < 0) {
    // Read on every stream: say it once
    if (warnedAboutMaxBytes !== raw) {
      warnedAboutMaxBytes = raw
      console.warn(`TRANSCODE_CACHE_MAX_MB: ignoring "${raw}", using ${DEFAULT_TRANSCODE_CACHE_MAX_MB}`)
    }
    return DEFAULT_TRANSCODE_CACHE_MAX_MB * 1024 * 1024
  }

  return Math.floor(megabytes * 1024 * 1024)
}

/** `TRANSCODE_CACHE_MAX_MB=0`, which turns transcoding off for the whole instance whatever the setting says. */
export function isTranscodingDisabled(): boolean {
  return getEnvCacheMaxBytes() === 0
}

/** What an admin set in Settings, or else the env var, or else the default. */
export async function getTranscodeCacheMaxBytes(): Promise<number> {
  if (isTranscodingDisabled()) return 0

  const stored = Number(await getAppProperty(TRANSCODE_CACHE_MAX_GB_KEY))
  return isTranscodeCacheGb(stored) ? Math.floor(stored * BYTES_PER_GB) : getEnvCacheMaxBytes()
}

/**
 * Size and modification time are part of the key, so a file that was replaced or had its tags
 * rewritten gets a new transcode; the old one is never asked for again and ages out of the cache.
 */
export function transcodeCacheKey(source: TranscodeSource): string {
  return createHash('sha1')
    .update(`${source.filePath}\n${source.size}\n${Math.floor(source.mtimeMs)}\n${PROFILE}`)
    .digest('hex')
}

export function transcodeCachePath(key: string): string {
  return path.join(getTranscodeCacheDir(), `${key}${CACHE_EXTENSION}`)
}

/** Unique per attempt: ffmpeg writes here and the result is renamed into place only when complete. */
export function transcodePartialPath(key: string): string {
  const attempt = `${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  return path.join(getTranscodeCacheDir(), `${key}.${attempt}${PARTIAL_EXTENSION}`)
}

async function listFiles(extension: string): Promise<CacheEntry[]> {
  const dir = getTranscodeCacheDir()
  const names = await fs.promises.readdir(dir).catch(() => [] as string[])
  const entries: CacheEntry[] = []

  for (const name of names) {
    if (!name.endsWith(extension)) continue
    const filePath = path.join(dir, name)
    const stat = await fs.promises.stat(filePath).catch(() => null)
    if (stat?.isFile()) entries.push({ path: filePath, size: stat.size, mtimeMs: stat.mtimeMs })
  }

  return entries
}

export function listCacheEntries(): Promise<CacheEntry[]> {
  return listFiles(CACHE_EXTENSION)
}

/**
 * The least recently served files that have to go for the cache to fit in `maxBytes`. The most
 * recent one always stays: it is what was just made or is playing, even if it alone is over the limit.
 */
export function pickEvictions(entries: CacheEntry[], maxBytes: number): CacheEntry[] {
  const oldestFirst = [...entries].sort((a, b) => a.mtimeMs - b.mtimeMs)
  let total = oldestFirst.reduce((sum, entry) => sum + entry.size, 0)
  const evicted: CacheEntry[] = []

  for (const entry of oldestFirst.slice(0, -1)) {
    if (total <= maxBytes) break
    evicted.push(entry)
    total -= entry.size
  }

  return evicted
}

export async function enforceCacheLimit(): Promise<void> {
  const evictions = pickEvictions(await listCacheEntries(), await getTranscodeCacheMaxBytes())
  await Promise.all(evictions.map(entry => fs.promises.rm(entry.path, { force: true })))
}

export async function getCacheSummary(): Promise<TranscodeCacheSummary> {
  const entries = await listCacheEntries()
  return {
    files: entries.length,
    bytes: entries.reduce((sum, entry) => sum + entry.size, 0),
    maxBytes: await getTranscodeCacheMaxBytes()
  }
}

/** Everything in the cache folder, half-written files included. */
export async function removeAllCacheFiles(): Promise<void> {
  const files = [...(await listCacheEntries()), ...(await listFiles(PARTIAL_EXTENSION))]
  await Promise.all(files.map(entry => fs.promises.rm(entry.path, { force: true })))
}

/** What a crash or a killed ffmpeg left half-written. */
export async function removeStalePartials(olderThanMs: number): Promise<void> {
  const cutoff = Date.now() - olderThanMs
  const stale = (await listFiles(PARTIAL_EXTENSION)).filter(entry => entry.mtimeMs < cutoff)
  await Promise.all(stale.map(entry => fs.promises.rm(entry.path, { force: true })))
}

/** Marks a file as just served, which is what keeps it away from the eviction. */
export async function touchCacheFile(filePath: string): Promise<void> {
  const now = new Date()
  await fs.promises.utimes(filePath, now, now).catch(() => undefined)
}

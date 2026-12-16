// @vitest-environment node
import { spawnSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockGetAppProperty, mockSetAppProperty } = vi.hoisted(() => ({
  mockGetAppProperty: vi.fn(),
  mockSetAppProperty: vi.fn()
}))

vi.mock('@/features/config/app-properties.repository', () => ({
  getAppProperty: (...args: unknown[]) => mockGetAppProperty(...args),
  setAppProperty: (...args: unknown[]) => mockSetAppProperty(...args)
}))

// The real thing or nothing: these run ffmpeg, and are skipped where there is none (with libopus)
const encoders = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf-8' })
const hasFfmpeg = encoders.status === 0 && /\blibopus\b/.test(encoders.stdout)

async function loadService() {
  vi.resetModules()
  delete (globalThis as { __transcoding?: unknown }).__transcoding
  return import('./transcode.service')
}

function sourceOf(filePath: string) {
  const stat = fs.statSync(filePath)
  return { filePath, size: stat.size, mtimeMs: stat.mtimeMs }
}

describe('transcode.service', () => {
  let dir: string
  let songPath: string

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tagr-transcode-'))
    songPath = path.join(dir, 'song.flac')
    if (hasFfmpeg) {
      spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-y', songPath])
    }
  })

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  beforeEach(() => {
    mockGetAppProperty.mockReset()
    mockSetAppProperty.mockReset().mockResolvedValue(undefined)
    vi.unstubAllEnvs()
    vi.stubEnv('DATABASE_URL', `file:${path.join(dir, 'tagr.db')}`)
    fs.rmSync(path.join(dir, 'transcodes'), { recursive: true, force: true })
  })

  describe('getTranscodingStatus', () => {
    it('is off for the whole instance with TRANSCODE_CACHE_MAX_MB=0', async () => {
      vi.stubEnv('TRANSCODE_CACHE_MAX_MB', '0')
      const { getTranscodingStatus } = await loadService()

      expect(await getTranscodingStatus()).toEqual({ available: false, reason: 'disabled' })
    })

    it.skipIf(!hasFfmpeg)('is available when ffmpeg can encode Opus', async () => {
      const { getTranscodingStatus } = await loadService()
      expect(await getTranscodingStatus()).toEqual({ available: true, reason: null })
    })
  })

  describe.skipIf(!hasFfmpeg)('ensureTranscoded', () => {
    it('makes the transcode once and serves it from the cache afterwards', async () => {
      const { ensureTranscoded, findCachedTranscode } = await loadService()
      const source = sourceOf(songPath)

      expect(await findCachedTranscode(source)).toBeNull()

      // Asked twice at once: one ffmpeg, one file
      const [first, second] = await Promise.all([ensureTranscoded(source, 1), ensureTranscoded(source, 1)])

      expect(first).not.toBeNull()
      expect(second).toBe(first)
      expect(fs.readFileSync(first!).subarray(0, 4).toString()).toBe('OggS')
      expect(await findCachedTranscode(source)).toBe(first)
      expect(fs.readdirSync(path.join(dir, 'transcodes'))).toHaveLength(1)
    })

    it('gives the same bytes when the same file is transcoded again', async () => {
      const { ensureTranscoded, clearTranscodeCache } = await loadService()
      const source = sourceOf(songPath)

      const first = fs.readFileSync((await ensureTranscoded(source, 1))!)
      await clearTranscodeCache()
      const second = fs.readFileSync((await ensureTranscoded(source, 1))!)

      expect(second.equals(first)).toBe(true)
    })

    it('answers null for a file ffmpeg cannot read, and does not try again right away', async () => {
      const { ensureTranscoded } = await loadService()
      const brokenPath = path.join(dir, 'broken.flac')
      fs.writeFileSync(brokenPath, 'not audio')
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

      expect(await ensureTranscoded(sourceOf(brokenPath), 2)).toBeNull()
      expect(await ensureTranscoded(sourceOf(brokenPath), 2)).toBeNull()

      expect(warn).toHaveBeenCalledTimes(1)
      expect(fs.readdirSync(path.join(dir, 'transcodes'))).toEqual([])
      warn.mockRestore()
    })

    it('empties the cache folder when cleared', async () => {
      const { ensureTranscoded, clearTranscodeCache, getTranscodeCacheSummary } = await loadService()
      await ensureTranscoded(sourceOf(songPath), 1)
      expect((await getTranscodeCacheSummary()).files).toBe(1)

      const summary = await clearTranscodeCache()

      expect(summary.files).toBe(0)
      expect(summary.bytes).toBe(0)
      expect(fs.readdirSync(path.join(dir, 'transcodes'))).toEqual([])
    })
  })

  describe('transcoding use', () => {
    it('is recorded once a day', async () => {
      const { markTranscodingUsed, TRANSCODING_LAST_USED_KEY } = await loadService()

      markTranscodingUsed(new Date('2026-12-16T10:00:00Z'))
      markTranscodingUsed(new Date('2026-12-16T22:00:00Z'))
      expect(mockSetAppProperty).toHaveBeenCalledTimes(1)
      expect(mockSetAppProperty).toHaveBeenCalledWith(TRANSCODING_LAST_USED_KEY, '2026-12-16T10:00:00.000Z')

      markTranscodingUsed(new Date('2026-12-17T00:30:00Z'))
      expect(mockSetAppProperty).toHaveBeenCalledTimes(2)
    })

    it('counts as in use for 7 days after the last transcode served', async () => {
      const { isTranscodingInUse } = await loadService()
      const now = Date.parse('2026-12-16T12:00:00Z')

      mockGetAppProperty.mockResolvedValue(null)
      expect(await isTranscodingInUse(now)).toBe(false)

      mockGetAppProperty.mockResolvedValue('2026-12-10T12:00:00Z')
      expect(await isTranscodingInUse(now)).toBe(true)

      mockGetAppProperty.mockResolvedValue('2026-12-09T11:59:00Z')
      expect(await isTranscodingInUse(now)).toBe(false)
    })
  })
})

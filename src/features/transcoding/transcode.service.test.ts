// @vitest-environment node
import { spawnSync } from 'child_process'
import fs from 'fs'
import http from 'http'
import type { AddressInfo } from 'net'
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

/** Lets a test hold the sweep of a cache clear open, as a folder with thousands of files would. */
const sweep = vi.hoisted(() => ({ gate: null as Promise<void> | null }))

vi.mock('./transcode-cache', async importOriginal => {
  const actual = await importOriginal<typeof import('./transcode-cache')>()
  return {
    ...actual,
    removeAllCacheFiles: async () => {
      await sweep.gate
      return actual.removeAllCacheFiles()
    }
  }
})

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
    sweep.gate = null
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

    it('does not keep half a song when the file stops being readable on the way', async () => {
      const { ensureTranscoded } = await loadService()
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      const song = fs.readFileSync(songPath)
      // Stands in for a network share that drops: ffmpeg gets an I/O error half way
      const server = http.createServer((_request, response) => {
        response.writeHead(200, { 'Content-Length': song.length })
        response.write(song.subarray(0, song.length / 2), () => setTimeout(() => response.destroy(), 100))
      })
      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))

      try {
        const filePath = `http://127.0.0.1:${(server.address() as AddressInfo).port}/song.flac`
        expect(await ensureTranscoded({ filePath, size: song.length, mtimeMs: 1 }, 1)).toBeNull()
        expect(warn).toHaveBeenCalledTimes(1)
        expect(fs.readdirSync(path.join(dir, 'transcodes'))).toEqual([])
      } finally {
        server.close()
        warn.mockRestore()
      }
    })

    it('makes what someone waits for first, and drops the oldest of what nobody does', async () => {
      const { ensureTranscoded } = await loadService()
      const finished: number[] = []
      const ask = (index: number, background: boolean) =>
        ensureTranscoded({ ...sourceOf(songPath), mtimeMs: index * 1000 }, 1, { background }).then(made => {
          if (made) finished.push(index)
          return made
        })

      // 1 and 2 take the slots, 3 to 8 queue up: two more than fit
      const background = [1, 2, 3, 4, 5, 6, 7, 8].map(index => ask(index, true))
      await vi.waitFor(
        () => {
          const state = (globalThis as unknown as { __transcoding: { jobs: Map<string, unknown> } }).__transcoding
          expect(state.jobs.size).toBe(6)
        },
        { interval: 1 }
      )
      // 8 is now the next song of someone, and 9 was never asked for before
      const waited = [ask(8, false), ask(9, false)]

      const made = await Promise.all(background)
      expect(await Promise.all(waited)).not.toContain(null)
      expect(made.filter(result => result === null)).toHaveLength(2)
      const later = finished.filter(index => index !== 8 && index !== 9).slice(2)
      for (const index of later) expect(finished.indexOf(index)).toBeGreaterThan(finished.indexOf(8))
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

  describe.skipIf(!hasFfmpeg)('clearTranscodeCache', () => {
    it('holds back a transcode asked for while the folder is being emptied, then makes it', async () => {
      const { ensureTranscoded, clearTranscodeCache } = await loadService()
      const source = sourceOf(songPath)
      const transcodesDir = path.join(dir, 'transcodes')
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

      let finishSweep!: () => void
      sweep.gate = new Promise<void>(resolve => {
        finishSweep = resolve
      })

      const clearing = clearTranscodeCache()
      const asked = ensureTranscoded(source, 1)

      // Time enough for ffmpeg to have been started: the sweep would then delete its file under it
      await new Promise(resolve => setTimeout(resolve, 150))
      const state = (globalThis as unknown as { __transcoding: { children: Set<unknown> } }).__transcoding
      expect(state.children.size).toBe(0)
      expect(fs.existsSync(transcodesDir) ? fs.readdirSync(transcodesDir) : []).toEqual([])

      finishSweep()
      await clearing
      const made = await asked

      expect(made).not.toBeNull()
      expect(fs.readFileSync(made!).subarray(0, 4).toString()).toBe('OggS')
      // Not written down as a file ffmpeg cannot handle
      expect(warn).not.toHaveBeenCalled()
      warn.mockRestore()
    })

    it('answers a second clear asked for meanwhile once the first is done', async () => {
      const { ensureTranscoded, clearTranscodeCache } = await loadService()
      await ensureTranscoded(sourceOf(songPath), 1)

      const [first, second] = await Promise.all([clearTranscodeCache(), clearTranscodeCache()])

      expect(first.files).toBe(0)
      expect(second.files).toBe(0)
    })
  })

  describe('setTranscodeCacheMaxGb', () => {
    it('saves the limit and removes at once what no longer fits', async () => {
      const { setTranscodeCacheMaxGb } = await loadService()
      const transcodesDir = path.join(dir, 'transcodes')
      fs.mkdirSync(transcodesDir)
      // Sparse files: 400 MB each that take no disk
      for (const [index, name] of ['old', 'mid', 'new'].entries()) {
        const file = path.join(transcodesDir, `${name}.opus`)
        fs.writeFileSync(file, '')
        fs.truncateSync(file, 400 * 1024 * 1024)
        fs.utimesSync(file, 1000 + index, 1000 + index)
      }
      const properties = new Map<string, string>()
      mockSetAppProperty.mockImplementation(async (key: string, value: string) => void properties.set(key, value))
      mockGetAppProperty.mockImplementation(async (key: string) => properties.get(key) ?? null)

      const summary = await setTranscodeCacheMaxGb(1)

      expect(properties.get('transcodeCacheMaxGb')).toBe('1')
      expect(summary).toEqual({ files: 2, bytes: 800 * 1024 * 1024, maxBytes: 1024 * 1024 * 1024 })
      expect(fs.readdirSync(transcodesDir).sort()).toEqual(['mid.opus', 'new.opus'])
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

// @vitest-environment node
import path from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getTranscodeCacheDir,
  getTranscodeCacheMaxBytes,
  pickEvictions,
  transcodeCacheKey,
  type CacheEntry
} from './transcode-cache'

const mockGetAppProperty = vi.hoisted(() => vi.fn())

vi.mock('@/features/config/app-properties.repository', () => ({ getAppProperty: mockGetAppProperty }))

const MB = 1024 * 1024

describe('transcode cache', () => {
  beforeEach(() => {
    vi.unstubAllEnvs()
    mockGetAppProperty.mockReset().mockResolvedValue(null)
  })

  describe('getTranscodeCacheDir', () => {
    it('sits next to the database', () => {
      vi.stubEnv('DATABASE_URL', 'file:/data/tagr.db')
      expect(getTranscodeCacheDir()).toBe(path.resolve('/data/transcodes'))
    })

    it('resolves a relative database path and ignores its query', () => {
      vi.stubEnv('DATABASE_URL', 'file:./data/tagr.db?mode=rwc')
      expect(getTranscodeCacheDir()).toBe(path.resolve('./data/transcodes'))
    })
  })

  describe('getTranscodeCacheMaxBytes', () => {
    it('defaults to 2 GB', async () => {
      vi.stubEnv('TRANSCODE_CACHE_MAX_MB', '')
      expect(await getTranscodeCacheMaxBytes()).toBe(2048 * MB)
    })

    it('reads the env var, where 0 means off', async () => {
      vi.stubEnv('TRANSCODE_CACHE_MAX_MB', '500')
      expect(await getTranscodeCacheMaxBytes()).toBe(500 * MB)
      vi.stubEnv('TRANSCODE_CACHE_MAX_MB', '0')
      expect(await getTranscodeCacheMaxBytes()).toBe(0)
    })

    it('falls back to the default for nonsense', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      vi.stubEnv('TRANSCODE_CACHE_MAX_MB', 'lots')
      expect(await getTranscodeCacheMaxBytes()).toBe(2048 * MB)
      vi.stubEnv('TRANSCODE_CACHE_MAX_MB', '-5')
      expect(await getTranscodeCacheMaxBytes()).toBe(2048 * MB)
      warn.mockRestore()
    })
  })

  describe('getTranscodeCacheMaxBytes with a limit set by an admin', () => {
    it('goes by it instead of the env var', async () => {
      vi.stubEnv('TRANSCODE_CACHE_MAX_MB', '500')
      mockGetAppProperty.mockResolvedValue('7.5')
      expect(await getTranscodeCacheMaxBytes()).toBe(7.5 * 1024 * MB)
    })

    it('stays off with TRANSCODE_CACHE_MAX_MB=0', async () => {
      vi.stubEnv('TRANSCODE_CACHE_MAX_MB', '0')
      mockGetAppProperty.mockResolvedValue('7.5')
      expect(await getTranscodeCacheMaxBytes()).toBe(0)
    })

    it.each(['', '0', '-1', 'lots', '1e9'])('ignores a stored %j', async stored => {
      vi.stubEnv('TRANSCODE_CACHE_MAX_MB', '')
      mockGetAppProperty.mockResolvedValue(stored)
      expect(await getTranscodeCacheMaxBytes()).toBe(2048 * MB)
    })
  })

  describe('transcodeCacheKey', () => {
    const source = { filePath: '/music/a.flac', size: 1000, mtimeMs: 1700000000000 }

    it('is stable for the same file', () => {
      expect(transcodeCacheKey(source)).toBe(transcodeCacheKey({ ...source }))
      expect(transcodeCacheKey(source)).toMatch(/^[0-9a-f]{40}$/)
    })

    it('changes when the file does', () => {
      const key = transcodeCacheKey(source)
      expect(transcodeCacheKey({ ...source, size: 1001 })).not.toBe(key)
      expect(transcodeCacheKey({ ...source, mtimeMs: source.mtimeMs + 1000 })).not.toBe(key)
      expect(transcodeCacheKey({ ...source, filePath: '/music/b.flac' })).not.toBe(key)
    })
  })

  describe('pickEvictions', () => {
    const entry = (name: string, sizeMb: number, mtimeMs: number): CacheEntry => ({
      path: `/cache/${name}.opus`,
      size: sizeMb * MB,
      mtimeMs
    })

    it('evicts nothing while the cache fits', () => {
      expect(pickEvictions([entry('a', 5, 1), entry('b', 5, 2)], 10 * MB)).toEqual([])
    })

    it('evicts the least recently served first, only as many as needed', () => {
      const entries = [entry('new', 5, 30), entry('old', 5, 10), entry('mid', 5, 20)]

      expect(pickEvictions(entries, 11 * MB).map(e => e.path)).toEqual(['/cache/old.opus'])
      expect(pickEvictions(entries, 6 * MB).map(e => e.path)).toEqual(['/cache/old.opus', '/cache/mid.opus'])
    })

    it('never evicts the most recent file, even when it alone is over the limit', () => {
      const entries = [entry('old', 5, 10), entry('new', 50, 20)]
      expect(pickEvictions(entries, 1 * MB).map(e => e.path)).toEqual(['/cache/old.opus'])
    })
  })
})

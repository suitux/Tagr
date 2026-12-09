import { afterEach, describe, expect, it, vi } from 'vitest'
import { musicBrainzApi } from './musicbrainz-api'

vi.mock('musicbrainz-api', () => ({
  MusicBrainzApi: class {},
  CoverArtArchiveApi: class {}
}))

describe('musicBrainzApi.fetchImage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('gives up on an image host that never answers', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort(new Error('timed out')))
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            if (init?.signal?.aborted) reject(init.signal.reason)
          })
      )
    )

    await expect(musicBrainzApi.fetchImage('https://example.test/cover.jpg')).rejects.toThrow('timed out')
    expect(timeout).toHaveBeenCalledWith(10_000)
  })

  it('returns the bytes and content type of a prompt response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } }))
    )

    const { buffer, contentType } = await musicBrainzApi.fetchImage('https://example.test/cover.png')

    expect(buffer).toEqual(Buffer.from([1, 2, 3]))
    expect(contentType).toBe('image/png')
  })
})

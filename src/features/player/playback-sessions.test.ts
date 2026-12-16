// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { getPlaybackSessionFormat, getPlaybackSessionStats, isPlayId, trackPlaybackRequest } from './playback-sessions'

describe('playback sessions', () => {
  it('accepts ids the browser makes up and nothing else', () => {
    expect(isPlayId('3f2b1c9e-8a47-4d1e-9b0a-1c2d3e4f5a6b')).toBe(true)
    expect(isPlayId('lx3k2p9a-4f8s0d2k1m')).toBe(true)
    expect(isPlayId(null)).toBe(false)
    expect(isPlayId('short')).toBe(false)
    expect(isPlayId('../../etc/passwd')).toBe(false)
  })

  it('adds up the requests and bytes of one play', () => {
    const first = trackPlaybackRequest('play-aaaa-1', 7, 'original')
    first(100)
    first(50)
    const second = trackPlaybackRequest('play-aaaa-1', 7, 'original')
    second(25)

    expect(getPlaybackSessionStats('play-aaaa-1', 7)).toEqual({ format: 'original', requests: 2, bytes: 175 })
  })

  it('keeps the format the play started with', () => {
    trackPlaybackRequest('play-bbbb-1', 7, 'original')
    trackPlaybackRequest('play-bbbb-1', 7, 'opus')

    expect(getPlaybackSessionFormat('play-bbbb-1', 7)).toBe('original')
  })

  it('knows nothing about a play of another song', () => {
    trackPlaybackRequest('play-cccc-1', 7, 'opus')

    expect(getPlaybackSessionFormat('play-cccc-1', 8)).toBeNull()
    expect(getPlaybackSessionStats('play-unknown', 7)).toBeNull()
  })
})

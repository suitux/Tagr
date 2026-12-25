import { describe, expect, it } from 'vitest'
import { estimateTranscodedBytes, isStreamingQuality, shouldTranscode } from './domain'

describe('shouldTranscode', () => {
  it('transcodes lossless files whatever their bitrate', () => {
    expect(shouldTranscode({ lossless: true, bitrate: 892_000 })).toBe(true)
    expect(shouldTranscode({ lossless: true, bitrate: null })).toBe(true)
  })

  it('transcodes lossy files only above 256 kbps', () => {
    expect(shouldTranscode({ lossless: false, bitrate: 320_000 })).toBe(true)
    expect(shouldTranscode({ lossless: false, bitrate: 256_000 })).toBe(false)
    expect(shouldTranscode({ lossless: false, bitrate: 128_000 })).toBe(false)
  })

  it('leaves a lossy file of unknown bitrate alone', () => {
    expect(shouldTranscode({ lossless: false, bitrate: null })).toBe(false)
  })
})

describe('estimateTranscodedBytes', () => {
  it('is about 1 MB per minute', () => {
    const fourMinutes = estimateTranscodedBytes(240)!
    expect(fourMinutes).toBeGreaterThan(3.8 * 1000 * 1000)
    expect(fourMinutes).toBeLessThan(4.5 * 1000 * 1000)
  })

  it('is unknown without a duration', () => {
    expect(estimateTranscodedBytes(null)).toBeNull()
    expect(estimateTranscodedBytes(0)).toBeNull()
  })
})

describe('isStreamingQuality', () => {
  it('accepts the three settings and nothing else', () => {
    expect(isStreamingQuality('original')).toBe(true)
    expect(isStreamingQuality('auto')).toBe(true)
    expect(isStreamingQuality('always')).toBe(true)
    expect(isStreamingQuality('high')).toBe(false)
    expect(isStreamingQuality(null)).toBe(false)
  })
})

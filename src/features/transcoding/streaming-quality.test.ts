import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const lossless = { lossless: true, bitrate: 900_000 }
const mp3 = { lossless: false, bitrate: 128_000 }

// The stored setting and the browser's Opus support are both read once per module instance
async function loadModule() {
  vi.resetModules()
  return import('./streaming-quality')
}

function stubConnection(connection: { type?: string; saveData?: boolean } | undefined) {
  Object.defineProperty(navigator, 'connection', { value: connection, configurable: true })
}

function stubOpusSupport(supported: boolean) {
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue(supported ? 'probably' : '')
}

describe('streaming quality', () => {
  beforeEach(() => {
    localStorage.clear()
    stubOpusSupport(true)
    stubConnection(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    stubConnection(undefined)
  })

  it('asks for the original by default', async () => {
    const { useStreamingQualityStore, wantsOpusStream } = await loadModule()

    expect(useStreamingQualityStore.getState().quality).toBe('original')
    expect(wantsOpusStream(lossless)).toBe(false)
  })

  it('remembers the choice on this device', async () => {
    const first = await loadModule()
    first.useStreamingQualityStore.getState().setQuality('always')

    const second = await loadModule()
    expect(second.useStreamingQualityStore.getState().quality).toBe('always')
  })

  it('ignores a stored value it does not know', async () => {
    const { STREAMING_QUALITY_STORAGE_KEY } = await loadModule()
    localStorage.setItem(STREAMING_QUALITY_STORAGE_KEY, 'ultra')

    const { useStreamingQualityStore } = await loadModule()
    expect(useStreamingQualityStore.getState().quality).toBe('original')
  })

  it('always asks for Opus on "always", but only for songs worth transcoding', async () => {
    const { useStreamingQualityStore, wantsOpusStream } = await loadModule()
    useStreamingQualityStore.getState().setQuality('always')

    expect(wantsOpusStream(lossless)).toBe(true)
    expect(wantsOpusStream(mp3)).toBe(false)
  })

  it('asks for Opus on "auto" only on mobile data or with data saver on', async () => {
    const { useStreamingQualityStore, wantsOpusStream } = await loadModule()
    useStreamingQualityStore.getState().setQuality('auto')

    stubConnection({ type: 'wifi' })
    expect(wantsOpusStream(lossless)).toBe(false)

    stubConnection({ type: 'cellular' })
    expect(wantsOpusStream(lossless)).toBe(true)

    stubConnection({ type: 'wifi', saveData: true })
    expect(wantsOpusStream(lossless)).toBe(true)
  })

  it('treats "auto" as the original where the browser cannot tell the network', async () => {
    const { useStreamingQualityStore, wantsOpusStream } = await loadModule()
    useStreamingQualityStore.getState().setQuality('auto')

    expect(wantsOpusStream(lossless)).toBe(false)
  })

  it('stops asking for Opus once the server has said it cannot transcode', async () => {
    const { useStreamingQualityStore, wantsOpusStream } = await loadModule()
    useStreamingQualityStore.getState().setQuality('always')

    // Not heard from yet: asking is harmless, the server answers with the original
    expect(wantsOpusStream(lossless)).toBe(true)

    useStreamingQualityStore.getState().setServerAvailable(false)
    expect(wantsOpusStream(lossless)).toBe(false)
    // The choice itself is kept for when the server can again
    expect(useStreamingQualityStore.getState().quality).toBe('always')

    useStreamingQualityStore.getState().setServerAvailable(true)
    expect(wantsOpusStream(lossless)).toBe(true)
  })

  it('never asks for Opus on a browser that cannot play it', async () => {
    stubOpusSupport(false)
    const { useStreamingQualityStore, wantsOpusStream } = await loadModule()
    useStreamingQualityStore.getState().setQuality('always')

    expect(wantsOpusStream(lossless)).toBe(false)
  })
})

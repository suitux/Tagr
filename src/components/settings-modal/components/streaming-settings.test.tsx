import { beforeEach, describe, expect, it, vi } from 'vitest'
import { usePlaybackDiagnosticsStore } from '@/features/player/playback-diagnostics'
import type { TranscodingInfo } from '@/features/transcoding/domain'
import { useStreamingQualityStore } from '@/features/transcoding/streaming-quality'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StreamingSettings } from './streaming-settings'

const mocks = vi.hoisted(() => ({
  role: 'listener' as 'listener' | 'admin',
  info: undefined as TranscodingInfo | undefined,
  canPlayOpus: true,
  canDetectNetworkType: true,
  confirm: vi.fn(),
  clearCache: vi.fn(),
  updateLimit: vi.fn()
}))

vi.mock('next-auth/react', () => ({
  useSession: () => ({ data: { user: { role: mocks.role } } })
}))

vi.mock('@/contexts/alert-dialog-context', () => ({
  useAlertDialog: () => ({ confirm: mocks.confirm })
}))

vi.mock('@/features/transcoding/hooks/use-transcoding', () => ({
  useTranscodingInfo: () => ({ data: mocks.info, isLoading: !mocks.info }),
  useClearTranscodeCache: () => ({ mutate: mocks.clearCache, isPending: false }),
  useUpdateTranscodeCacheLimit: () => ({ mutate: mocks.updateLimit, isPending: false })
}))

vi.mock('@/features/player/network-info', () => ({
  canDetectNetworkType: () => mocks.canDetectNetworkType,
  isMeteredConnection: () => false,
  describeNetwork: () => null
}))

vi.mock('@/features/transcoding/streaming-quality', async importOriginal => ({
  ...(await importOriginal<typeof import('@/features/transcoding/streaming-quality')>()),
  canPlayOpus: () => mocks.canPlayOpus
}))

const AVAILABLE: TranscodingInfo = { status: { available: true, reason: null } }
const CACHE = { files: 12, bytes: 60 * 1024 * 1024, maxBytes: 2048 * 1024 * 1024 }

const radio = (quality: string) => screen.getByRole('radio', { name: `streaming.settings.quality.${quality}.label` })

function renderSettings(info: TranscodingInfo = AVAILABLE, role: 'listener' | 'admin' = 'listener') {
  mocks.info = info
  mocks.role = role
  const user = userEvent.setup()
  render(<StreamingSettings />)
  return user
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  mocks.canPlayOpus = true
  mocks.canDetectNetworkType = true
  useStreamingQualityStore.setState({ quality: 'original' })
  usePlaybackDiagnosticsStore.setState({ enabled: false })
})

describe('StreamingSettings', () => {
  it('starts on Original and saves the choice on this device', async () => {
    const user = renderSettings()

    expect(radio('original')).toBeChecked()

    await user.click(radio('auto'))

    expect(useStreamingQualityStore.getState().quality).toBe('auto')
    expect(localStorage.getItem('tagr-streaming-quality')).toBe('auto')
  })

  it('explains that the first play may still be the original once a lighter quality is chosen', async () => {
    const user = renderSettings()
    expect(screen.queryByText('streaming.settings.firstPlayNote')).not.toBeInTheDocument()

    await user.click(radio('always'))

    expect(screen.getByText('streaming.settings.firstPlayNote')).toBeInTheDocument()
  })

  it('warns that Automatic cannot work where the browser does not tell the network type', async () => {
    mocks.canDetectNetworkType = false
    const user = renderSettings()

    await user.click(radio('auto'))

    expect(screen.getByText('streaming.settings.autoUnsupported')).toBeInTheDocument()
  })

  it.each(['disabled', 'ffmpegMissing'] as const)('locks the choice when the server cannot transcode (%s)', reason => {
    useStreamingQualityStore.setState({ quality: 'always' })
    renderSettings({ status: { available: false, reason } })

    expect(radio('original')).toBeChecked()
    expect(radio('always')).toBeDisabled()
    expect(screen.getByText(`streaming.settings.unavailable.${reason}`)).toBeInTheDocument()
    // What was chosen is kept for when transcoding comes back
    expect(useStreamingQualityStore.getState().quality).toBe('always')
  })

  it('locks the choice on a browser that cannot play Opus', () => {
    mocks.canPlayOpus = false
    renderSettings()

    expect(radio('auto')).toBeDisabled()
    expect(screen.getByText('streaming.settings.unsupportedBrowser')).toBeInTheDocument()
  })

  it('keeps the cache and the diagnostics away from non-admins', () => {
    renderSettings()

    expect(screen.queryByText('streaming.settings.cacheTitle')).not.toBeInTheDocument()
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('asks an admin to confirm before the cache is cleared', async () => {
    const user = renderSettings({ ...AVAILABLE, cache: CACHE }, 'admin')

    await user.click(screen.getByRole('button', { name: 'streaming.settings.clearCache' }))

    expect(mocks.clearCache).not.toHaveBeenCalled()
    expect(mocks.confirm).toHaveBeenCalledTimes(1)

    mocks.confirm.mock.calls[0][0].action.onClick()
    expect(mocks.clearCache).toHaveBeenCalledTimes(1)
  })

  it('has nothing to clear in an empty cache', () => {
    renderSettings({ ...AVAILABLE, cache: { ...CACHE, files: 0, bytes: 0 } }, 'admin')

    expect(screen.getByRole('button', { name: 'streaming.settings.clearCache' })).toBeDisabled()
  })

  describe('the cache limit', () => {
    const input = () => screen.getByRole('spinbutton', { name: 'streaming.settings.limitLabel' })
    const save = () => screen.getByRole('button', { name: 'common.save' })

    it('shows the current limit and saves another one', async () => {
      const user = renderSettings({ ...AVAILABLE, cache: CACHE }, 'admin')
      expect(input()).toHaveValue(2)
      expect(save()).toBeDisabled()

      await user.clear(input())
      await user.type(input(), '10')
      await user.click(save())

      expect(mocks.confirm).not.toHaveBeenCalled()
      expect(mocks.updateLimit).toHaveBeenCalledWith(10, expect.anything())
    })

    it('asks first when songs would have to go', async () => {
      const user = renderSettings({ ...AVAILABLE, cache: { ...CACHE, bytes: 1.5 * 1024 ** 3 } }, 'admin')

      await user.clear(input())
      await user.type(input(), '1')
      await user.click(save())

      expect(mocks.updateLimit).not.toHaveBeenCalled()
      mocks.confirm.mock.calls[0][0].action.onClick()
      expect(mocks.updateLimit).toHaveBeenCalledWith(1, expect.anything())
    })

    it.each(['0', '0.4', '10001'])('does not take %s', async value => {
      const user = renderSettings({ ...AVAILABLE, cache: CACHE }, 'admin')

      await user.clear(input())
      expect(save()).toBeDisabled()
      await user.type(input(), value)

      expect(save()).toBeDisabled()
    })

    it('is not there while the server has transcoding turned off', () => {
      renderSettings({ status: { available: false, reason: 'disabled' }, cache: { ...CACHE, maxBytes: 0 } }, 'admin')
      expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument()
    })
  })

  it('lets an admin turn the playback diagnostics on for this device', async () => {
    const user = renderSettings({ ...AVAILABLE, cache: CACHE }, 'admin')

    await user.click(screen.getByRole('checkbox', { name: 'streaming.settings.diagnosticsLabel' }))

    expect(usePlaybackDiagnosticsStore.getState().enabled).toBe(true)
  })
})

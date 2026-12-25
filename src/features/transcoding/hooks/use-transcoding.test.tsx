import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useStreamingQualityStore } from '../streaming-quality'
import { useTranscodingAvailabilitySync } from './use-transcoding'

const { mockGet } = vi.hoisted(() => ({ mockGet: vi.fn() }))

vi.mock('@/lib/axios', () => ({
  api: { get: mockGet }
}))

function renderSync() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )

  return renderHook(() => useTranscodingAvailabilitySync(), { wrapper })
}

function mockServer(available: boolean) {
  mockGet.mockResolvedValue({
    data: { success: true, status: { available, reason: available ? null : 'disabled' } }
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  useStreamingQualityStore.setState({ quality: 'original', serverAvailable: null })
})

describe('useTranscodingAvailabilitySync', () => {
  it('does not ask the server on a device that streams the original', async () => {
    mockServer(true)

    renderSync()
    await Promise.resolve()

    expect(mockGet).not.toHaveBeenCalled()
    expect(useStreamingQualityStore.getState().serverAvailable).toBeNull()
  })

  it('tells the player when the server cannot transcode', async () => {
    mockServer(false)
    useStreamingQualityStore.setState({ quality: 'always' })

    renderSync()

    await waitFor(() => expect(useStreamingQualityStore.getState().serverAvailable).toBe(false))
    expect(mockGet).toHaveBeenCalledWith('/transcoding')
  })

  it('asks once a lighter stream is chosen', async () => {
    mockServer(true)
    renderSync()

    act(() => useStreamingQualityStore.getState().setQuality('auto'))

    await waitFor(() => expect(useStreamingQualityStore.getState().serverAvailable).toBe(true))
  })
})

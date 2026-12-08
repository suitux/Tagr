import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useAnalyzeSong } from './use-analyze-song'

const mocks = vi.hoisted(() => ({ mutate: vi.fn(), loading: vi.fn(), success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast: { loading: mocks.loading, success: mocks.success, error: mocks.error } }))
vi.mock('./use-bulk-update-songs', () => ({
  useBulkUpdateSongs: () => ({ mutateAsync: mocks.mutate, isPending: false })
}))

beforeEach(() => {
  vi.resetAllMocks()
  mocks.loading.mockReturnValue('toast-id')
})

describe('single track analysis', () => {
  it('analyzes only the chosen song and shows completion', async () => {
    mocks.mutate.mockResolvedValue({ results: [{ songId: 42, ok: true, song: { id: 42 } }] })
    const { result } = renderHook(() => useAnalyzeSong())
    await act(() => result.current.analyzeSong(42))
    expect(mocks.mutate).toHaveBeenCalledWith({ target: { mode: 'ids', songIds: [42] }, analyze: true })
    expect(mocks.success).toHaveBeenCalledWith('analysis.analyzedTrack', { id: 'toast-id' })
  })

  it.each([{ results: [{ songId: 42, ok: false, error: 'ffmpeg failed' }] }, { results: [] }])(
    'reports failed or missing results instead of success',
    async outcome => {
      mocks.mutate.mockResolvedValue(outcome)
      const { result } = renderHook(() => useAnalyzeSong())
      await act(() => result.current.analyzeSong(42))
      expect(mocks.error).toHaveBeenCalledWith(
        'analysis.analyzeTrackError',
        expect.objectContaining({ id: 'toast-id' })
      )
      expect(mocks.success).not.toHaveBeenCalled()
    }
  )

  it('reports request failures', async () => {
    mocks.mutate.mockRejectedValue(new Error('Network error'))
    const { result } = renderHook(() => useAnalyzeSong())
    await act(() => result.current.analyzeSong(42))
    expect(mocks.error).toHaveBeenCalledWith('analysis.analyzeTrackError', {
      id: 'toast-id',
      description: 'Network error'
    })
  })
})

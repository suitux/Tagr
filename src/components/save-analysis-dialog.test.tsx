import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SaveAnalysisDialog } from './save-analysis-dialog'

const mocks = vi.hoisted(() => ({ mutate: vi.fn(), success: vi.fn(), error: vi.fn(), close: vi.fn() }))
vi.mock('@/features/songs/hooks/use-bulk-update-songs', () => ({
  useBulkUpdateSongs: () => ({ mutateAsync: mocks.mutate, isPending: false })
}))
vi.mock('sonner', () => ({ toast: { success: mocks.success, error: mocks.error } }))
const target = { mode: 'ids' as const, songIds: [1] }

beforeEach(() => vi.resetAllMocks())

describe('save analysis confirmation', () => {
  it('saves only the fields explicitly selected', async () => {
    mocks.mutate.mockResolvedValue({ results: [{ songId: 1, ok: true, saved: true }] })
    const user = userEvent.setup()
    render(<SaveAnalysisDialog open onOpenChange={mocks.close} target={target} />)
    await user.click(screen.getByRole('checkbox', { name: 'analysis.key' }))
    await user.click(screen.getByRole('button', { name: 'analysis.save' }))
    await waitFor(() =>
      expect(mocks.mutate).toHaveBeenCalledWith(
        expect.objectContaining({ target, saveAnalysis: { bpm: true, key: false } })
      )
    )
    expect(mocks.success).toHaveBeenCalled()
    expect(mocks.close).toHaveBeenCalledWith(false)
  })

  it('disables saving with neither field selected', async () => {
    const user = userEvent.setup()
    render(<SaveAnalysisDialog open onOpenChange={mocks.close} target={target} />)
    for (const checkbox of screen.getAllByRole('checkbox')) await user.click(checkbox)
    expect(screen.getByRole('button', { name: 'analysis.save' })).toBeDisabled()
  })

  it('surfaces per-file errors with the song id', async () => {
    mocks.mutate.mockResolvedValue({ results: [{ songId: 1, ok: false, error: 'Permission denied' }] })
    const user = userEvent.setup()
    render(<SaveAnalysisDialog open onOpenChange={mocks.close} target={target} />)
    await user.click(screen.getByRole('button', { name: 'analysis.save' }))
    await waitFor(() =>
      expect(mocks.error).toHaveBeenCalledWith(
        'analysis.result',
        expect.objectContaining({ description: '#1: Permission denied' })
      )
    )
    expect(mocks.success).not.toHaveBeenCalled()
  })
})

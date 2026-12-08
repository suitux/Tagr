import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useBulkSelectionStore } from '@/stores/bulk-selection-store'
import { useHomeStore } from '@/stores/home-store'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BulkActionBar } from './bulk-action-bar'

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  canEdit: true,
  view: 'folder',
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn()
}))

vi.mock('sonner', () => ({ toast: { success: mocks.success, warning: mocks.warning, error: mocks.error } }))
vi.mock('@/features/songs/hooks/use-can-edit-song', () => ({ useCanEditSong: () => mocks.canEdit }))
vi.mock('@/hooks/use-selected-view', () => ({ useSelectedView: () => ({ selectedView: mocks.view }) }))
vi.mock('@/hooks/use-breakpoint', () => ({ useBreakpoint: () => 'desktop' }))
vi.mock('@/features/smart-playlists/hooks/use-smart-playlists', () => ({ useSmartPlaylists: () => ({ data: null }) }))
vi.mock('@/features/trash/hooks/use-can-manage-trash', () => ({
  useCanManageTrash: () => false,
  useCanPurgeTrash: () => false
}))
vi.mock('@/features/trash/hooks/use-trash-actions', () => ({ useTrashActions: () => ({}) }))
vi.mock('@/features/songs/hooks/use-bulk-update-songs', () => ({
  useBulkUpdateSongs: () => ({ mutateAsync: mocks.update, isPending: false })
}))
vi.mock('@/features/musicbrainz/hooks/use-bulk-fetch-musicbrainz-cover', () => ({
  useBulkFetchMusicBrainzCover: () => ({ isPending: false })
}))
vi.mock('@/features/musicbrainz/hooks/use-bulk-musicbrainz', () => ({
  useBulkApplyMusicBrainz: () => ({ isPending: false })
}))
vi.mock('@/features/songs/hooks/use-bulk-update-song-picture', () => ({
  useBulkUpdateSongPicture: () => ({ isPending: false })
}))
vi.mock('@/components/bulk-confirm-modal/bulk-confirm-modal', () => ({
  BulkConfirmModal: ({ open, onConfirm }: { open: boolean; onConfirm: () => void }) =>
    open ? <button onClick={onConfirm}>Confirm</button> : null
}))
vi.mock('@/components/bulk-musicbrainz-modal/bulk-musicbrainz-modal', () => ({ BulkMusicBrainzModal: () => null }))
vi.mock('@/components/bulk-edit-modal/bulk-edit-modal', () => ({ BulkEditModal: () => null }))
vi.mock('./bulk-cover-picker-modal', () => ({ BulkCoverPickerModal: () => null }))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.canEdit = true
  mocks.view = 'folder'
  useBulkSelectionStore.setState({ selection: { mode: 'explicit', ids: new Set([1, 2]) } })
})

describe('analyze selection action', () => {
  it('confirms the selected target and reports partial failures', async () => {
    mocks.update.mockResolvedValue({
      results: [
        { songId: 1, ok: true, song: { id: 1, folderPath: '/music', fileName: 'a.mp3' } },
        { songId: 2, ok: false, error: 'ffmpeg failed' }
      ]
    })
    render(
      <TooltipProvider>
        <BulkActionBar loadedSongs={[]} />
      </TooltipProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'analysis.analyzeSelection' }))
    fireEvent.click(screen.getByText('Confirm'))
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith(
        expect.objectContaining({
          target: { mode: 'ids', songIds: [1, 2] },
          analyze: true,
          onProgress: expect.any(Function)
        })
      )
    )
    await waitFor(() =>
      expect(useHomeStore.getState().bulkLastResult).toMatchObject({
        kind: 'analysis',
        updated: { count: 1 },
        failed: { count: 1, errors: [{ path: '2', error: 'ffmpeg failed' }] }
      })
    )
    expect(mocks.warning).toHaveBeenCalled()
  })

  it.each([
    { canEdit: false, view: 'folder' },
    { canEdit: true, view: 'trash' }
  ])('does not offer analysis without edit permission or in the trash', ({ canEdit, view }) => {
    mocks.canEdit = canEdit
    mocks.view = view
    render(
      <TooltipProvider>
        <BulkActionBar loadedSongs={[]} />
      </TooltipProvider>
    )
    expect(screen.queryByRole('button', { name: 'analysis.analyzeSelection' })).not.toBeInTheDocument()
  })
})

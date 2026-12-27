import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Song } from '@/features/songs/domain'
import { BulkEditFormBody } from './bulk-edit-form-body'

vi.mock('@/features/songs/hooks/use-bulk-edit-fields', () => ({
  useBulkEditFields: () => ({ fields: { hidden: [], custom: ['MOOD'] }, saveFields: vi.fn() })
}))
vi.mock('@/features/songs/hooks/use-metadata-keys', () => ({
  useMetadataKeys: () => ({ data: [] })
}))

function setup() {
  const songs = [
    { title: 'First', artist: 'Duo', album: 'Live', metadata: [{ key: 'MOOD', value: 'Calm' }] },
    { title: 'Second', artist: 'Duo', album: 'Live', metadata: [{ key: 'MOOD', value: 'Calm' }] }
  ] as unknown as Song[]
  const onSubmit = vi.fn()
  render(
    <BulkEditFormBody
      loadedSongs={songs}
      totalAffected={songs.length}
      onSubmit={onSubmit}
      onCancel={vi.fn()}
      cancelLabel='Cancel'
      continueLabel='Next'
    />
  )
  return { user: userEvent.setup(), onSubmit, next: screen.getByRole('button', { name: 'Next' }) }
}

describe('undoing a single bulk edit', () => {
  it('restores a cleared field and submits only the other change', async () => {
    const { user, onSubmit, next } = setup()
    const artist = screen.getByDisplayValue('Duo')
    await user.clear(artist)
    const undoArtist = screen.getByRole('button', { name: 'bulkEdit.edit.undoField' })
    await user.clear(screen.getByDisplayValue('Live'))
    await user.click(undoArtist)

    expect(artist).toHaveValue('Duo')
    expect(onSubmit).not.toHaveBeenCalled()
    await user.click(next)
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ metadata: { album: null }, customMetadata: [] }))
  })

  it('leaves mixed titles untouched and lets the last pending edit be undone', async () => {
    const { user, next, onSubmit } = setup()
    const title = screen.getByPlaceholderText('bulkEdit.edit.variousPlaceholder')
    await user.type(title, 'Shared')
    await user.click(screen.getByRole('button', { name: 'bulkEdit.edit.undoField' }))

    expect(title).toHaveValue('')
    expect(next).toBeDisabled()
    await user.clear(screen.getByDisplayValue('Calm'))
    await user.click(screen.getByRole('button', { name: 'bulkEdit.edit.undoField' }))
    expect(screen.getByDisplayValue('Calm')).toBeInTheDocument()
    expect(next).toBeDisabled()
    await user.type(title, 'Edited')
    await user.click(next)
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ metadata: { title: 'Edited' }, customMetadata: [] }))
  })
})

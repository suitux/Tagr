import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Song } from '@/features/songs/domain'
import { fireEvent, render, screen } from '@testing-library/react'
import { SongRowContextMenu } from './song-row-context-menu'

const mocks = vi.hoisted(() => ({ canEdit: true, context: 'folder' }))
vi.mock('@/features/songs/hooks/use-can-edit-song', () => ({ useCanEditSong: () => mocks.canEdit }))
vi.mock('@/features/trash/hooks/use-can-manage-trash', () => ({ useCanManageTrash: () => false }))
vi.mock('@/hooks/use-selection-context', () => ({ useSelectionContext: () => ({ type: mocks.context }) }))
vi.mock('@/components/ui/context-menu', () => ({
  ContextMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ContextMenuTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  ContextMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ContextMenuSeparator: () => <hr />,
  ContextMenuItem: ({
    children,
    onSelect,
    disabled,
    asChild
  }: {
    children: React.ReactNode
    onSelect?: () => void
    disabled?: boolean
    asChild?: boolean
  }) =>
    asChild ? (
      <>{children}</>
    ) : (
      <button onClick={onSelect} disabled={disabled}>
        {children}
      </button>
    )
}))

const song = { id: 42, bpm: null, bpmSource: null, musicalKey: null, musicalKeySource: null } as Song
const onAnalyze = vi.fn()

function show(row: Song, isAnalyzing = false) {
  return render(
    <SongRowContextMenu row={row} totalSongs={1} onAnalyze={onAnalyze} isAnalyzing={isAnalyzing}>
      <div>Track</div>
    </SongRowContextMenu>
  )
}

beforeEach(() => {
  mocks.canEdit = true
  mocks.context = 'folder'
  onAnalyze.mockReset()
})

describe('track analysis context action', () => {
  it.each([
    song,
    { ...song, bpm: 125, bpmSource: 'tag' },
    { ...song, musicalKey: 'C major', musicalKeySource: 'analysis' },
    { ...song, bpm: 0, musicalKey: 'F#m', musicalKeySource: 'tag' }
  ])('offers analysis when BPM or key is missing', row => {
    show(row)
    fireEvent.click(screen.getByRole('button', { name: 'analysis.analyzeTrack' }))
    expect(onAnalyze).toHaveBeenCalledWith(42)
  })

  it('does not offer analysis when both values are present, including legacy rows', () => {
    show({ ...song, bpm: 120, musicalKey: 'F#m' })
    expect(screen.queryByRole('button', { name: 'analysis.analyzeTrack' })).not.toBeInTheDocument()
  })

  it.each([
    { canEdit: false, context: 'folder' },
    { canEdit: true, context: 'trash' }
  ])('does not offer analysis to listeners or in trash', ({ canEdit, context }) => {
    mocks.canEdit = canEdit
    mocks.context = context
    show(song)
    expect(screen.queryByRole('button', { name: 'analysis.analyzeTrack' })).not.toBeInTheDocument()
  })

  it('disables analysis while another track is being analyzed', () => {
    show(song, true)
    expect(screen.getByRole('button', { name: 'analysis.analyzeTrack' })).toBeDisabled()
  })
})

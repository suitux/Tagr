import { beforeEach, describe, expect, it, vi } from 'vitest'
import { type ReactNode, useState } from 'react'
import { DetailPanelMusicInfoSection } from '@/components/panels/detail-panel/components/detail-panel-music-info-section'
import { useSongColumns } from '@/components/panels/main-content/components/columns/columns'
import type { Song } from '@/features/songs/domain'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SongListSettings } from './song-list-settings'

const config = vi.hoisted(() => ({ value: null as string | null, put: vi.fn() }))
vi.mock('@/lib/axios', () => ({
  api: {
    get: async () => ({ data: { success: true, value: config.value } }),
    put: async (_url: string, body: { value: string }) => {
      config.put(body)
      config.value = body.value
      return { data: { success: true, value: body.value } }
    }
  }
}))
vi.mock('@/features/songs/hooks/use-default-sort-order', () => ({
  useDefaultSortOrder: () => ({ defaultSorting: { sortField: 'title', sort: 'asc' }, setDefaultSorting: vi.fn() })
}))
vi.mock('@/features/songs/hooks/use-detail-panel-fields', () => ({
  useDetailPanelFields: () => ({ isFieldVisible: (field: string) => field === 'musicalKey' })
}))
vi.mock('@/components/panels/detail-panel/components/detail-panel-row/detail-panel-row', () => ({
  DetailPanelRow: ({ value, displayValue }: { value: string; displayValue?: ReactNode }) => (
    <div data-testid='detail-key'>{displayValue ?? value}</div>
  )
}))

const songs = [
  { id: 1, musicalKey: 'F#m', musicalKeySource: 'tag', bpm: 128, bpmSource: 'tag' },
  { id: 2, musicalKey: 'C major', musicalKeySource: 'analysis', bpm: 120, bpmSource: 'analysis' },
  { id: 3, musicalKey: null, musicalKeySource: null, bpm: null }
] as Song[]

function Displays() {
  const columns = useSongColumns()
  const table = useReactTable({ data: songs, columns, getCoreRowModel: getCoreRowModel() })
  return (
    <>
      {table.getRowModel().rows.map(row => {
        return row
          .getAllCells()
          .filter(cell => ['musicalKey', 'bpm'].includes(cell.column.id))
          .map(cell => (
            <div key={cell.id} data-testid={`${cell.column.id === 'musicalKey' ? 'key' : 'bpm'}-${row.original.id}`}>
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
            </div>
          ))
      })}
      {songs.map(song => (
        <DetailPanelMusicInfoSection key={song.id} song={song} />
      ))}
    </>
  )
}

function App() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }))
  return (
    <QueryClientProvider client={client}>
      <SongListSettings />
      <Displays />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  config.value = null
  config.put.mockClear()
})

describe('musical key setting', () => {
  it('updates both displays for tagged and estimated keys and persists per user', async () => {
    const user = userEvent.setup()
    const app = render(<App />)
    expect(await screen.findByTestId('key-1')).toHaveTextContent('F# minor')
    expect(screen.getAllByTestId('detail-key')[0]).toHaveTextContent('F# minorfields.keyFromTag')
    expect(screen.getAllByTestId('detail-key')[1]).toHaveTextContent('C majorfields.keyEstimated')
    expect(screen.getByTestId('bpm-1').firstElementChild).toHaveClass('text-center')
    expect(screen.getByTestId('bpm-1')).toHaveTextContent('128')
    expect(screen.getByTestId('bpm-2').firstElementChild).toHaveClass('text-primary')
    expect(screen.getByTestId('bpm-1').firstElementChild).not.toHaveClass('text-primary')
    expect(screen.getByTestId('bpm-3').textContent).toBe('')
    expect(screen.getByTestId('key-1').firstElementChild).toHaveClass('justify-center')
    expect(screen.getByTestId('key-1').querySelector('[data-variant="outline"]')).toHaveClass('text-muted-foreground')
    expect(screen.getByTestId('key-2').querySelector('[data-variant]')).toHaveClass('text-primary')
    await user.click(screen.getByRole('combobox', { name: 'songListSettings.keyFormatLabel' }))
    await user.click(screen.getByRole('option', { name: 'songListSettings.keyFormatCamelot' }))
    await waitFor(() => expect(config.put).toHaveBeenCalledWith({ key: 'musicalKeyFormat', value: '"camelot"' }))
    expect(screen.getByTestId('key-1')).toHaveTextContent('11A')
    expect(screen.getByTestId('key-2')).toHaveTextContent('8B')
    expect(screen.getByTestId('key-2').querySelector('[data-variant]')).toHaveClass('text-primary', 'border-current')
    expect(screen.getAllByTestId('detail-key')[0]).toHaveTextContent('11Afields.keyFromTag')
    expect(screen.getAllByTestId('detail-key')[1]).toHaveTextContent('8Bfields.keyEstimated')

    app.unmount()
    render(<App />)
    await waitFor(() => expect(screen.getAllByTestId('detail-key')[0]).toHaveTextContent('11Afields.keyFromTag'))
    expect(screen.getByTestId('key-2')).toHaveTextContent('8B')
  })
})

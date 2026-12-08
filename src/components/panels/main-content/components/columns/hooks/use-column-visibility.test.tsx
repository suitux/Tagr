import { describe, expect, it, vi } from 'vitest'
import type { Song } from '@/features/songs/domain'
import type { ColumnDef } from '@tanstack/react-table'
import { renderHook } from '@testing-library/react'
import useColumnVisibility from './use-column-visibility'

vi.mock('@/features/config/hooks/use-config', () => ({
  useConfig: () => ({ data: { title: false } })
}))

describe('column visibility', () => {
  it('uses configured defaults for missing columns and retains saved choices', () => {
    const columns: ColumnDef<Song>[] = [
      { id: 'title' },
      { id: 'musicalKey' },
      { id: 'year' },
      { id: 'select', enableHiding: false },
      { id: 'unknown' }
    ]
    const { result } = renderHook(() => useColumnVisibility({ columns }))
    expect(result.current.data).toMatchObject({
      title: false,
      musicalKey: true,
      year: false,
      select: true,
      unknown: false
    })
  })
})

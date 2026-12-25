import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useAdjacentSongs } from './use-adjacent-songs'

const { mockGet } = vi.hoisted(() => ({ mockGet: vi.fn() }))

vi.mock('@/lib/axios', () => ({
  api: { get: mockGet }
}))

function renderAdjacent(shuffle: boolean) {
  // No staleTime: everything is stale at once, as a song is after a minute in the app
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )

  return renderHook(() => useAdjacentSongs(1, '/music', undefined, undefined, undefined, null, shuffle, 3), {
    wrapper
  })
}

/** What the browser reports when a phone leaves and re-enters coverage. */
function reconnect() {
  act(() => {
    onlineManager.setOnline(false)
    onlineManager.setOnline(true)
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  let picks = 0
  // Like the server in shuffle: another song on every request
  mockGet.mockImplementation(async () => ({
    data: { success: true, previous: null, next: { id: 100 + ++picks } }
  }))
})

afterEach(() => {
  onlineManager.setOnline(true)
})

describe('useAdjacentSongs', () => {
  it('keeps the shuffled pick of a play when the connection comes back', async () => {
    const { result } = renderAdjacent(true)
    await waitFor(() => expect(result.current.data?.next?.id).toBe(101))

    reconnect()
    await new Promise(resolve => setTimeout(resolve, 20))

    expect(mockGet).toHaveBeenCalledTimes(1)
    expect(result.current.data?.next?.id).toBe(101)
  })

  it('still refreshes the neighbours of an ordered queue', async () => {
    const { result } = renderAdjacent(false)
    await waitFor(() => expect(result.current.data?.next?.id).toBe(101))

    reconnect()

    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2))
  })
})

'use client'

import { api } from '@/lib/axios'
import { useQuery } from '@tanstack/react-query'

interface PeaksResponse {
  success: true
  peaks: number[]
  duration: number
}

async function fetchPeaks(songId: number): Promise<PeaksResponse['peaks']> {
  const response = await api.get<PeaksResponse>(`/songs/${songId}/peaks`)
  return response.data.peaks
}

/** `enabled: false` holds the request back; peaks already in the cache are returned regardless. */
export function useSongPeaks(songId: number | undefined, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ['song-peaks', songId],
    queryFn: () => fetchPeaks(songId!),
    enabled: enabled && songId !== undefined,
    retry: 1,
    staleTime: Infinity,
    gcTime: 1000 * 60 * 30
  })
}

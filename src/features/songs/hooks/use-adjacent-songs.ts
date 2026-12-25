import { api } from '@/lib/axios'
import { useQuery } from '@tanstack/react-query'
import type { Song, SongColumnFilters } from '../domain'
import type { SongsSortParams } from './use-songs-by-folder'

interface AdjacentSongsResponse {
  success: true
  previous: Song | null
  next: Song | null
}

async function fetchAdjacentSongs(
  songId: number,
  folderPath: string,
  search?: string,
  sorting?: SongsSortParams,
  filters?: SongColumnFilters,
  smartPlaylistId?: number | null,
  shuffle?: boolean
): Promise<{ previous: Song | null; next: Song | null }> {
  const params: Record<string, string | number | undefined> = {
    folderPath,
    search,
    ...sorting
  }

  if (smartPlaylistId) {
    params.smartPlaylistId = smartPlaylistId
  }

  if (shuffle) {
    params.shuffle = 'true'
  }

  if (filters) {
    for (const [field, value] of Object.entries(filters)) {
      if (value) params[`filter.${field}`] = value
    }
  }

  const { data } = await api.get<AdjacentSongsResponse>(`/songs/${songId}/adjacent`, { params })

  return { previous: data.previous, next: data.next }
}

export function useAdjacentSongs(
  songId: number | null,
  folderPath: string | null,
  search?: string,
  sorting?: SongsSortParams,
  filters?: SongColumnFilters,
  smartPlaylistId?: number | null,
  shuffle?: boolean,
  shuffleTick?: number
) {
  return useQuery({
    queryKey: [
      'songs',
      'adjacent',
      songId,
      folderPath,
      search,
      sorting?.sortField,
      sorting?.sort,
      filters,
      smartPlaylistId,
      shuffle,
      shuffle ? shuffleTick : undefined
    ],
    queryFn: () => fetchAdjacentSongs(songId!, folderPath!, search, sorting, filters, smartPlaylistId, shuffle),
    enabled: !!songId && (!!folderPath || !!smartPlaylistId),
    gcTime: shuffle ? 0 : undefined,
    // The server picks the next shuffled song at random on every request, so a background refetch
    // (the connection coming back) would swap it for another one, after the player may have
    // preloaded it. One pick per play: `shuffleTick` in the key is what asks for a new one.
    staleTime: shuffle ? Infinity : undefined
  })
}

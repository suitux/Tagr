'use client'

import { useEffect } from 'react'
import { api } from '@/lib/axios'
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TranscodeCacheSummary, TranscodingInfo } from '../domain'
import { useStreamingQualityStore } from '../streaming-quality'

export const transcodingQueryOptions = queryOptions({
  queryKey: ['transcoding'],
  queryFn: async () => {
    const { data } = await api.get<{ success: true } & TranscodingInfo>('/transcoding')
    return { status: data.status, cache: data.cache } satisfies TranscodingInfo
  }
})

/** Whether the server can transcode, plus the size of its cache for an admin. */
export function useTranscodingInfo() {
  return useQuery(transcodingQueryOptions)
}

/**
 * Tells the player whether the server can transcode, so a device set to a lighter stream stops
 * asking for it where there is none to be had. The server is only asked on devices that chose one.
 *
 * Must be mounted in an always-present component (ResponsiveLayout).
 */
export function useTranscodingAvailabilitySync() {
  const quality = useStreamingQualityStore(s => s.quality)
  const setServerAvailable = useStreamingQualityStore(s => s.setServerAvailable)
  const { data } = useQuery({ ...transcodingQueryOptions, enabled: quality !== 'original' })

  const available = data?.status.available

  useEffect(() => {
    if (available !== undefined) setServerAvailable(available)
  }, [available, setServerAvailable])
}

export function useUpdateTranscodeCacheLimit() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (maxGb: number) => {
      const { data } = await api.put<{ success: true; cache: TranscodeCacheSummary }>('/transcoding/cache', { maxGb })
      return data.cache
    },
    onSuccess: cache => {
      queryClient.setQueryData(transcodingQueryOptions.queryKey, info => (info ? { ...info, cache } : info))
    }
  })
}

export function useClearTranscodeCache() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async () => {
      const { data } = await api.delete<{ success: true; cache: TranscodeCacheSummary }>('/transcoding/cache')
      return data.cache
    },
    onSuccess: cache => {
      queryClient.setQueryData(transcodingQueryOptions.queryKey, info => (info ? { ...info, cache } : info))
    }
  })
}

'use client'

import { api } from '@/lib/axios'
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TranscodeCacheSummary, TranscodingInfo } from '../domain'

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

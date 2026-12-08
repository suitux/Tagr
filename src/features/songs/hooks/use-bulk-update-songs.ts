'use client'

import { incrementEditCount } from '@/components/star-prompt-dialog'
import { invalidateAllHistoryQueryKeys } from '@/features/history/hooks/use-history'
import { type AnalysisFields, type SongMetadataUpdate } from '@/features/metadata/domain'
import { type BulkTarget } from '@/features/songs/bulk-target'
import { type SongWithMetadata } from '@/features/songs/domain'
import { applySongUpdates, invalidateBulkTargetQueries } from '@/features/songs/hooks/bulk-cache-sync'
import { METADATA_KEYS_QUERY_KEY } from '@/features/songs/hooks/use-metadata-keys'
import { collectNdjsonBulkResponse, type NdjsonBulkProgress } from '@/lib/ndjson-stream'
import { useBulkSelectionStore } from '@/stores/bulk-selection-store'
import { useMutation, useQueryClient } from '@tanstack/react-query'

type BulkUpdateResult =
  | { songId: number; ok: true; song: SongWithMetadata; saved?: boolean }
  | { songId: number; ok: false; error: string }

export type BulkProgress = NdjsonBulkProgress<BulkUpdateResult>

interface BulkUpdateParams {
  target: BulkTarget
  metadata?: Partial<SongMetadataUpdate>
  customMetadata?: { key: string; value: string | null }[]
  saveAnalysis?: AnalysisFields
  analyze?: boolean
  onProgress?: (progress: BulkProgress) => void
}

async function bulkUpdate(params: BulkUpdateParams) {
  const { onProgress, ...payload } = params

  const response = await fetch('/api/songs/bulk', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload)
  })

  return collectNdjsonBulkResponse<BulkUpdateResult>(response, onProgress)
}

export function useBulkUpdateSongs() {
  const queryClient = useQueryClient()
  const clear = useBulkSelectionStore(s => s.clear)

  return useMutation({
    mutationFn: bulkUpdate,
    onSuccess: (data, variables) => {
      const updatedSongs = data.results.filter(result => result.ok).map(result => result.song)

      if (updatedSongs.length > 0) {
        applySongUpdates(queryClient, updatedSongs)
        if (!variables.analyze) {
          invalidateAllHistoryQueryKeys(queryClient)
          incrementEditCount()
        }

        // A bulk edit can introduce an extended tag key the library never had.
        if (variables.customMetadata?.length || variables.saveAnalysis?.key) {
          void queryClient.invalidateQueries({ queryKey: METADATA_KEYS_QUERY_KEY })
        }
      }

      invalidateBulkTargetQueries(queryClient, variables.target)

      if (!variables.saveAnalysis && !variables.analyze) clear()
    }
  })
}

'use client'

import axios from 'axios'
import { toast } from 'sonner'
import { useTranslations } from 'next-intl'
import { invalidateAllHistoryQueryKeys } from '@/features/history/hooks/use-history'
import { Song } from '@/features/songs/domain'
import { applySongUpdates } from '@/features/songs/hooks/bulk-cache-sync'
import { useMutation, useQueryClient } from '@tanstack/react-query'

interface UpdatePictureResponse {
  success: true
  song: Song
}

interface UpdatePictureError {
  success: false
  error: string
}

type UpdatePictureResult = UpdatePictureResponse | UpdatePictureError

interface UpdatePictureParams {
  songId: number
  file: File
}

async function updateSongPicture({ songId, file }: UpdatePictureParams): Promise<Song> {
  const formData = new FormData()
  formData.append('image', file)

  // Plain axios: the shared `api` instance forces a JSON content type, which would serialize the form data.
  const response = await axios
    .put<UpdatePictureResult>(`/api/songs/${songId}/picture`, formData)
    .catch((error: unknown) => {
      // Surface the server's own message instead of "Request failed with status code 500".
      const serverError = axios.isAxiosError<UpdatePictureError>(error) ? error.response?.data?.error : undefined
      throw serverError ? new Error(serverError) : error
    })

  if (!response.data.success) {
    throw new Error(response.data.error)
  }

  return response.data.song
}

export function useUpdateSongPicture() {
  const queryClient = useQueryClient()
  const t = useTranslations('previewCard')

  return useMutation({
    mutationFn: updateSongPicture,
    onSuccess: updatedSong => {
      applySongUpdates(queryClient, [updatedSong])
      invalidateAllHistoryQueryKeys(queryClient)
    },
    onError: error => {
      toast.error(t('editCoverError'), { description: error.message })
    }
  })
}

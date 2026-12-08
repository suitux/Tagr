import { toast } from 'sonner'
import { useConfig } from '@/features/config/hooks/use-config'
import { useUpdateConfig } from '@/features/config/hooks/use-update-config'
import { toMusicalKeyFormat, type MusicalKeyFormat } from '@/features/songs/musical-key-format'

const parse = (value: string | null): MusicalKeyFormat => {
  if (!value) return 'standard'
  try {
    return toMusicalKeyFormat(JSON.parse(value))
  } catch {
    return 'standard'
  }
}

export function useMusicalKeyFormat() {
  const { data } = useConfig({ key: 'musicalKeyFormat', parser: parse, defaultData: 'standard' as MusicalKeyFormat })
  const { mutate, isPending } = useUpdateConfig({ parser: parse })

  const setFormat = (format: MusicalKeyFormat) => {
    mutate(
      { key: 'musicalKeyFormat', value: JSON.stringify(format) },
      {
        onError: error => toast.error(error.message)
      }
    )
  }

  return { format: toMusicalKeyFormat(data), setFormat, isPending }
}

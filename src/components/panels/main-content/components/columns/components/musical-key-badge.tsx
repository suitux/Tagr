import { Badge } from '@/components/ui/badge'
import { formatMusicalKey, type MusicalKeyFormat } from '@/features/songs/musical-key-format'

export function MusicalKeyBadge({
  value,
  format,
  estimated = false
}: {
  value: string | null
  format: MusicalKeyFormat
  estimated?: boolean
}) {
  const label = formatMusicalKey(value, format)
  if (!label) return null

  return (
    <Badge
      variant='outline'
      className={`border-current bg-transparent ${estimated ? 'text-orange-700 dark:text-orange-300' : 'text-muted-foreground'}`}
    >
      {label}
    </Badge>
  )
}

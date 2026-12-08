import { Badge } from '@/components/ui/badge'
import { formatMusicalKey, type MusicalKeyFormat } from '@/features/songs/musical-key-format'
import { cn } from '@/lib/utils'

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
      className={cn('border-current bg-transparent', estimated ? 'text-primary' : 'text-muted-foreground')}
    >
      {label}
    </Badge>
  )
}

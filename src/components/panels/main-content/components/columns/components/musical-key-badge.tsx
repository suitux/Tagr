import { Badge } from '@/components/ui/badge'
import { formatMusicalKey, type MusicalKeyFormat } from '@/features/songs/musical-key-format'

const KEY_COLORS: Record<string, string> = {
  '1A': 'text-rose-700 dark:text-rose-300',
  '1B': 'text-rose-600 dark:text-rose-400',
  '2A': 'text-orange-700 dark:text-orange-300',
  '2B': 'text-orange-600 dark:text-orange-400',
  '3A': 'text-amber-700 dark:text-amber-300',
  '3B': 'text-amber-600 dark:text-amber-400',
  '4A': 'text-yellow-700 dark:text-yellow-300',
  '4B': 'text-yellow-600 dark:text-yellow-400',
  '5A': 'text-lime-700 dark:text-lime-300',
  '5B': 'text-lime-600 dark:text-lime-400',
  '6A': 'text-green-700 dark:text-green-300',
  '6B': 'text-green-600 dark:text-green-400',
  '7A': 'text-teal-700 dark:text-teal-300',
  '7B': 'text-teal-600 dark:text-teal-400',
  '8A': 'text-cyan-700 dark:text-cyan-300',
  '8B': 'text-cyan-600 dark:text-cyan-400',
  '9A': 'text-blue-700 dark:text-blue-300',
  '9B': 'text-blue-600 dark:text-blue-400',
  '10A': 'text-indigo-700 dark:text-indigo-300',
  '10B': 'text-indigo-600 dark:text-indigo-400',
  '11A': 'text-violet-700 dark:text-violet-300',
  '11B': 'text-violet-600 dark:text-violet-400',
  '12A': 'text-fuchsia-700 dark:text-fuchsia-300',
  '12B': 'text-fuchsia-600 dark:text-fuchsia-400'
}

export function MusicalKeyBadge({ value, format }: { value: string | null; format: MusicalKeyFormat }) {
  const label = formatMusicalKey(value, format)
  if (!label) return null
  const camelot = formatMusicalKey(value, 'camelot')
  const color = camelot ? KEY_COLORS[camelot] : undefined

  return (
    <Badge variant='outline' className={`border-current bg-transparent ${color ?? 'text-muted-foreground'}`}>
      {label}
    </Badge>
  )
}

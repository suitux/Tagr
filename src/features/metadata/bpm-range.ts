export interface BpmRange {
  min: number
  max: number
}

export const DEFAULT_BPM_RANGE: BpmRange = { min: 50, max: 210 }
export const BPM_LIMITS = { min: 40, max: 300 } as const

export function isBpmRange(value: unknown): value is BpmRange {
  if (!value || typeof value !== 'object') return false
  const range = value as Record<string, unknown>
  return (
    typeof range.min === 'number' &&
    Number.isInteger(range.min) &&
    typeof range.max === 'number' &&
    Number.isInteger(range.max) &&
    range.min >= BPM_LIMITS.min &&
    range.max <= BPM_LIMITS.max &&
    range.min < range.max
  )
}

export function bpmRangeKey(range: BpmRange): string {
  return `${range.min}-${range.max}`
}

/** Select an octave of the measured tempo, preferring the unadjusted estimate. */
export function fitBpmToRange(bpm: number, range: BpmRange): number | null {
  for (const factor of [1, 2, 0.5, 4, 0.25, 8, 0.125]) {
    const candidate = Math.round(bpm * factor)
    if (candidate >= range.min && candidate <= range.max) return candidate
  }
  return null
}

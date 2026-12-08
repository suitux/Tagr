import { getAppProperty, setAppProperty } from '@/features/config/app-properties.repository'
import { DEFAULT_BPM_RANGE, isBpmRange, type BpmRange } from './bpm-range'

const KEY = 'analysis.bpmRange'

export async function getBpmRange(): Promise<BpmRange> {
  const stored = await getAppProperty(KEY)
  if (stored === null) return DEFAULT_BPM_RANGE
  try {
    const value: unknown = JSON.parse(stored)
    if (isBpmRange(value)) return value
  } catch {
    // Use the default for malformed legacy or manually edited settings.
  }
  return DEFAULT_BPM_RANGE
}

export async function setBpmRange(range: BpmRange): Promise<void> {
  if (!isBpmRange(range)) throw new Error('Invalid BPM range')
  await setAppProperty(KEY, JSON.stringify(range))
}

import { getAppProperty, setAppProperty } from '@/features/config/app-properties.repository'
import { DEFAULT_BPM_RANGE, isBpmRange, type BpmRange } from './bpm-range'

const KEY = 'analysis.bpmRange'

export async function getBpmRange(): Promise<BpmRange> {
  const stored = await getAppProperty(KEY)
  if (stored === null) return DEFAULT_BPM_RANGE
  const value: unknown = JSON.parse(stored)
  if (!isBpmRange(value)) throw new Error('Invalid stored BPM range')
  return value
}

export async function setBpmRange(range: BpmRange): Promise<void> {
  if (!isBpmRange(range)) throw new Error('Invalid BPM range')
  await setAppProperty(KEY, JSON.stringify(range))
}

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getBpmRange, setBpmRange } from './bpm-settings.service'

const mocks = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }))
vi.mock('@/features/config/app-properties.repository', () => ({
  getAppProperty: mocks.get,
  setAppProperty: mocks.set
}))

beforeEach(() => {
  vi.resetAllMocks()
})

describe('shared BPM settings', () => {
  it('uses the legacy analysis range if no setting exists', async () => {
    mocks.get.mockResolvedValue(null)
    expect(await getBpmRange()).toEqual({ min: 50, max: 210 })
  })

  it('persists and reads a valid range', async () => {
    await setBpmRange({ min: 120, max: 200 })
    expect(mocks.set).toHaveBeenCalledWith('analysis.bpmRange', '{"min":120,"max":200}')
    mocks.get.mockResolvedValue('{"min":120,"max":200}')
    expect(await getBpmRange()).toEqual({ min: 120, max: 200 })
  })

  it('falls back to the default for invalid stored settings', async () => {
    mocks.get.mockResolvedValue('{"min":200,"max":120}')
    await expect(getBpmRange()).resolves.toEqual({ min: 50, max: 210 })
    mocks.get.mockResolvedValue('not json')
    await expect(getBpmRange()).resolves.toEqual({ min: 50, max: 210 })
  })
})

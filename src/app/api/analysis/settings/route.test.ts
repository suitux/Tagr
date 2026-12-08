import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET, PUT } from './route'

const mocks = vi.hoisted(() => ({ guard: vi.fn(), get: vi.fn(), set: vi.fn() }))
vi.mock('@/lib/api/auth-guard', () => ({ requireRole: mocks.guard }))
vi.mock('@/features/metadata/bpm-settings.service', () => ({ getBpmRange: mocks.get, setBpmRange: mocks.set }))

const request = (body: unknown) =>
  new Request('http://localhost/api/analysis/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })

beforeEach(() => {
  vi.resetAllMocks()
  mocks.guard.mockResolvedValue({ authorized: true })
  mocks.get.mockResolvedValue({ min: 50, max: 210 })
})

describe('BPM settings API', () => {
  it('allows taggers to read but requires admins to change settings', async () => {
    mocks.guard.mockResolvedValue({ authorized: false, response: new Response(null, { status: 403 }) })
    expect((await GET()).status).toBe(403)
    expect((await PUT(request({ min: 120, max: 200 }))).status).toBe(403)
    expect(mocks.guard).toHaveBeenCalledTimes(2)
    expect(mocks.guard).toHaveBeenNthCalledWith(1, 'tagger')
    expect(mocks.guard).toHaveBeenNthCalledWith(2, 'admin')
    expect(mocks.get).not.toHaveBeenCalled()
    expect(mocks.set).not.toHaveBeenCalled()
  })

  it.each([
    { min: 200, max: 120 },
    { min: 20, max: 200 },
    { min: 120, max: 301 },
    { min: '120', max: 200 },
    { min: 120.5, max: 200 },
    null
  ])('rejects invalid ranges %j', async range => {
    expect((await PUT(request(range))).status).toBe(400)
    expect(mocks.set).not.toHaveBeenCalled()
  })

  it('reads and saves valid settings', async () => {
    expect(await (await GET()).json()).toEqual({ success: true, settings: { min: 50, max: 210 } })
    expect(await (await PUT(request({ min: 120, max: 200 }))).json()).toEqual({
      success: true,
      settings: { min: 120, max: 200 }
    })
    expect(mocks.set).toHaveBeenCalledWith({ min: 120, max: 200 })
  })
})

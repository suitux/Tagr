import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'
import { PUT } from './route'

const { mockRequireRole, mockSetMaxGb } = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockSetMaxGb: vi.fn()
}))

vi.mock('@/lib/api/auth-guard', () => ({
  requireRole: (...args: unknown[]) => mockRequireRole(...args)
}))

vi.mock('@/features/transcoding/transcode.service', () => ({
  clearTranscodeCache: vi.fn(),
  setTranscodeCacheMaxGb: (...args: unknown[]) => mockSetMaxGb(...args)
}))

const CACHE = { files: 1, bytes: 10, maxBytes: 100 }

const put = (body: unknown) =>
  PUT(new Request('http://localhost/api/transcoding/cache', { method: 'PUT', body: JSON.stringify(body) }))

beforeEach(() => {
  vi.clearAllMocks()
  mockRequireRole.mockResolvedValue({ authorized: true, session: { user: { id: '1' } } })
  mockSetMaxGb.mockResolvedValue(CACHE)
})

describe('PUT /api/transcoding/cache', () => {
  it('sets the limit and answers with the cache as it is left', async () => {
    const response = await put({ maxGb: 5.5 })

    expect(mockSetMaxGb).toHaveBeenCalledWith(5.5)
    expect(await response.json()).toEqual({ success: true, cache: CACHE })
  })

  it('is for admins only', async () => {
    mockRequireRole.mockResolvedValue({ authorized: false, response: NextResponse.json({}, { status: 403 }) })

    expect((await put({ maxGb: 5 })).status).toBe(403)
    expect(mockRequireRole).toHaveBeenCalledWith('admin')
    expect(mockSetMaxGb).not.toHaveBeenCalled()
  })

  it.each([0, 0.1, -1, 10_001, '5', null, undefined])('refuses %j', async maxGb => {
    expect((await put({ maxGb })).status).toBe(400)
    expect(mockSetMaxGb).not.toHaveBeenCalled()
  })
})

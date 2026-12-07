// @vitest-environment node
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockAuth, mockGetTrustedProxyUsername } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockGetTrustedProxyUsername: vi.fn()
}))

vi.mock('@/auth', () => ({ auth: () => mockAuth() }))

vi.mock('@/features/proxy-auth/proxy-auth.service', () => ({
  getTrustedProxyUsername: (...args: unknown[]) => mockGetTrustedProxyUsername(...args)
}))

import { proxy } from './proxy'

const ORIGIN = 'http://tagr.test'

const run = async (path: string, method = 'GET') => {
  const response = await proxy(new NextRequest(`${ORIGIN}${path}`, { method }))
  return response.headers.get('location')?.replace(ORIGIN, '') ?? 'next'
}

const session = (name: string, authMethod: 'proxy' | 'credentials') => ({ user: { name, authMethod } })

beforeEach(() => {
  mockAuth.mockReset().mockResolvedValue(null)
  mockGetTrustedProxyUsername.mockReset().mockReturnValue(null)
})

describe('proxy without a trusted header', () => {
  it('sends anonymous requests to the login page', async () => {
    expect(await run('/library')).toBe('/login')
    expect(await run('/login')).toBe('next')
  })

  it('keeps signed-in users away from the login page', async () => {
    mockAuth.mockResolvedValue(session('admin', 'credentials'))

    expect(await run('/login')).toBe('/')
    expect(await run('/library')).toBe('next')
  })

  it('lets auth, share and proxy-login routes through', async () => {
    expect(await run('/api/auth/session')).toBe('next')
    expect(await run('/share/abc')).toBe('next')
    expect(await run('/api/share/abc')).toBe('next')
    expect(await run('/proxy-login?callbackUrl=%2F')).toBe('next')
    expect(mockGetTrustedProxyUsername).not.toHaveBeenCalled()
  })
})

describe('proxy with a trusted header', () => {
  beforeEach(() => mockGetTrustedProxyUsername.mockReturnValue('alice'))

  it('signs anonymous requests in, keeping where they were going', async () => {
    expect(await run('/library/music/Rock?song=3')).toBe(
      `/proxy-login?callbackUrl=${encodeURIComponent('/library/music/Rock?song=3')}`
    )
  })

  it('never does it on the login page, so a rejected user can still use a password', async () => {
    expect(await run('/login?sso=unknownUser')).toBe('next')
  })

  it('only does it for GET requests', async () => {
    expect(await run('/api/songs/1', 'PATCH')).toBe('/login')
  })

  it('leaves a matching session alone', async () => {
    mockAuth.mockResolvedValue(session('alice', 'proxy'))

    expect(await run('/library')).toBe('next')
  })

  it('switches user when the proxy names someone else', async () => {
    mockAuth.mockResolvedValue(session('bob', 'proxy'))

    expect(await run('/library')).toBe(`/proxy-login?callbackUrl=${encodeURIComponent('/library')}`)
    expect(await run('/login')).toBe(`/proxy-login?callbackUrl=${encodeURIComponent('/')}`)
  })

  it('leaves a session opened with a password alone', async () => {
    mockAuth.mockResolvedValue(session('bob', 'credentials'))

    expect(await run('/library')).toBe('next')
  })
})

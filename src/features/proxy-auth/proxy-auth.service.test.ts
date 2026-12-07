// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockFindUserByUsername } = vi.hoisted(() => ({ mockFindUserByUsername: vi.fn() }))

vi.mock('@/features/users/users.repository', () => ({
  findUserByUsername: (...args: unknown[]) => mockFindUserByUsername(...args)
}))

import { getPeerNonce, installPeerIpStamp, PEER_HEADER } from './peer-ip-stamp'
import { resetProxyAuthConfigForTests } from './proxy-auth.config'
import { getTrustedProxyUsername, readPeerIp, resolveProxyUser } from './proxy-auth.service'

installPeerIpStamp()

const stamped = (peer: string, extra: Record<string, string> = {}) =>
  new Headers({ [PEER_HEADER]: `${getPeerNonce()}:${peer}`, ...extra })

function configure(env: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) vi.stubEnv(key, undefined as never)
    else vi.stubEnv(key, value)
  }
  resetProxyAuthConfigForTests()
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  mockFindUserByUsername.mockReset()
  configure({ AUTH_PROXY_HEADER: 'Remote-User', AUTH_PROXY_ALLOWED_IPS: '172.16.0.0/12,fd00::/8', AUTH_USER: 'admin' })
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  resetProxyAuthConfigForTests()
})

describe('readPeerIp', () => {
  it('reads the stamped address', () => {
    expect(readPeerIp(stamped('172.18.0.2'))).toBe('172.18.0.2')
    expect(readPeerIp(stamped('fd00::2'))).toBe('fd00::2')
  })

  it('unwraps IPv4-mapped addresses and drops the zone', () => {
    expect(readPeerIp(stamped('::ffff:172.18.0.2'))).toBe('172.18.0.2')
    expect(readPeerIp(stamped('fe80::1%eth0'))).toBe('fe80::1')
  })

  it('ignores a stamp without the process nonce', () => {
    expect(readPeerIp(new Headers())).toBeNull()
    expect(readPeerIp(new Headers({ [PEER_HEADER]: '172.18.0.2' }))).toBeNull()
    expect(readPeerIp(new Headers({ [PEER_HEADER]: `${'0'.repeat(64)}:172.18.0.2` }))).toBeNull()
    expect(readPeerIp(new Headers({ [PEER_HEADER]: ':172.18.0.2' }))).toBeNull()
  })

  it('ignores a stamp that is not an address', () => {
    expect(readPeerIp(stamped('proxy.local'))).toBeNull()
  })
})

describe('getTrustedProxyUsername', () => {
  it('returns the header when the peer is allow-listed', () => {
    expect(getTrustedProxyUsername(stamped('172.18.0.2', { 'Remote-User': ' alice ' }))).toBe('alice')
    expect(getTrustedProxyUsername(stamped('::ffff:172.18.0.2', { 'remote-user': 'alice' }))).toBe('alice')
    expect(getTrustedProxyUsername(stamped('fd00::2', { 'Remote-User': 'alice' }))).toBe('alice')
  })

  it('ignores the header from any other peer', () => {
    expect(getTrustedProxyUsername(stamped('203.0.113.7', { 'Remote-User': 'admin' }))).toBeNull()
    expect(getTrustedProxyUsername(stamped('2001:db8::1', { 'Remote-User': 'admin' }))).toBeNull()
  })

  it('does not believe X-Forwarded-For nor a forged stamp', () => {
    const headers = new Headers({
      'Remote-User': 'admin',
      'X-Forwarded-For': '172.18.0.2',
      'X-Real-IP': '172.18.0.2',
      [PEER_HEADER]: 'forged:172.18.0.2'
    })

    expect(getTrustedProxyUsername(headers)).toBeNull()
  })

  it('needs a non-empty header', () => {
    expect(getTrustedProxyUsername(stamped('172.18.0.2'))).toBeNull()
    expect(getTrustedProxyUsername(stamped('172.18.0.2', { 'Remote-User': '   ' }))).toBeNull()
  })

  it('is off when the feature is not configured', () => {
    configure({ AUTH_PROXY_HEADER: undefined })
    expect(getTrustedProxyUsername(stamped('172.18.0.2', { 'Remote-User': 'admin' }))).toBeNull()

    configure({ AUTH_PROXY_HEADER: 'Remote-User', AUTH_PROXY_ALLOWED_IPS: undefined })
    expect(getTrustedProxyUsername(stamped('172.18.0.2', { 'Remote-User': 'admin' }))).toBeNull()

    configure({ AUTH_PROXY_ALLOWED_IPS: '172.16.0.0/12,traefik' })
    expect(getTrustedProxyUsername(stamped('172.18.0.2', { 'Remote-User': 'admin' }))).toBeNull()
  })
})

describe('resolveProxyUser', () => {
  it('maps AUTH_USER onto the admin account without touching the database', async () => {
    expect(await resolveProxyUser('admin')).toEqual({ id: 'admin', name: 'admin', email: 'admin@local', role: 'admin' })
    expect(mockFindUserByUsername).not.toHaveBeenCalled()
  })

  it('maps an existing user onto its own role', async () => {
    mockFindUserByUsername.mockResolvedValue({ id: 7, username: 'alice', role: 'tagger', password: 'hash' })

    expect(await resolveProxyUser('alice')).toEqual({ id: '7', name: 'alice', email: 'alice@local', role: 'tagger' })
    expect(mockFindUserByUsername).toHaveBeenCalledWith('alice')
  })

  it('keeps a username that already is an email as the email', async () => {
    mockFindUserByUsername.mockResolvedValue({ id: 8, username: 'bob@example.com', role: 'listener', password: 'hash' })

    expect(await resolveProxyUser('bob@example.com')).toMatchObject({ name: 'bob@example.com', email: 'bob@example.com' })
  })

  it('rejects a user Tagr does not know', async () => {
    mockFindUserByUsername.mockResolvedValue(null)

    expect(await resolveProxyUser('nobody')).toBeNull()
  })
})

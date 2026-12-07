// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { parseAllowedPeers, readProxyAuthConfig } from './proxy-auth.config'

describe('parseAllowedPeers', () => {
  it('accepts single addresses and CIDR ranges, IPv4 and IPv6', () => {
    const { allowedPeers, entries, invalid } = parseAllowedPeers(' 172.16.0.0/12, 10.0.0.5 ,fd00::/8,::1,')

    expect(invalid).toBeUndefined()
    expect(entries).toBe(4)
    expect(allowedPeers.check('172.18.0.2', 'ipv4')).toBe(true)
    expect(allowedPeers.check('172.32.0.1', 'ipv4')).toBe(false)
    expect(allowedPeers.check('10.0.0.5', 'ipv4')).toBe(true)
    expect(allowedPeers.check('10.0.0.6', 'ipv4')).toBe(false)
    expect(allowedPeers.check('fd12::1', 'ipv6')).toBe(true)
    expect(allowedPeers.check('::1', 'ipv6')).toBe(true)
    expect(allowedPeers.check('2001:db8::1', 'ipv6')).toBe(false)
  })

  it.each(['traefik', '10.0.0.0/33', '10.0.0.0/', '10.0.0.0/8/8', 'fd00::/129', '10.0.0.0/-1', '*'])(
    'reports "%s" as invalid',
    entry => {
      expect(parseAllowedPeers(`127.0.0.1,${entry}`).invalid).toBe(entry)
    }
  )
})

describe('readProxyAuthConfig', () => {
  it('is disabled without AUTH_PROXY_HEADER', () => {
    expect(readProxyAuthConfig({ AUTH_PROXY_ALLOWED_IPS: '127.0.0.1' } as never).status).toBe('disabled')
    expect(readProxyAuthConfig({ AUTH_PROXY_HEADER: '  ' } as never).status).toBe('disabled')
  })

  it('refuses to run without an allow-list', () => {
    expect(readProxyAuthConfig({ AUTH_PROXY_HEADER: 'Remote-User' } as never).status).toBe('invalid')
    expect(readProxyAuthConfig({ AUTH_PROXY_HEADER: 'Remote-User', AUTH_PROXY_ALLOWED_IPS: ' , ' } as never).status).toBe(
      'invalid'
    )
  })

  it('refuses an allow-list with a bad entry instead of using the rest', () => {
    const result = readProxyAuthConfig({ AUTH_PROXY_HEADER: 'Remote-User', AUTH_PROXY_ALLOWED_IPS: '127.0.0.1,nope' } as never)

    expect(result).toMatchObject({ status: 'invalid', reason: expect.stringContaining('nope') })
  })

  it('lower-cases the header name', () => {
    const result = readProxyAuthConfig({ AUTH_PROXY_HEADER: ' Remote-User ', AUTH_PROXY_ALLOWED_IPS: '127.0.0.1' } as never)

    expect(result).toMatchObject({ status: 'enabled', config: { header: 'remote-user' } })
  })
})

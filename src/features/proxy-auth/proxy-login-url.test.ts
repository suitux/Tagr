import { describe, expect, it } from 'vitest'
import { buildProxyLoginPath, sanitizeCallbackUrl } from './proxy-login-url'

describe('sanitizeCallbackUrl', () => {
  it('keeps same-origin paths', () => {
    expect(sanitizeCallbackUrl('/library/music?song=3')).toBe('/library/music?song=3')
  })

  it.each([null, undefined, '', 'library', 'https://evil.test', '//evil.test', '/\\evil.test', 'javascript:alert(1)'])(
    'falls back to / for %s',
    value => {
      expect(sanitizeCallbackUrl(value)).toBe('/')
    }
  )

  it('never points back at the sign-in route', () => {
    expect(sanitizeCallbackUrl('/proxy-login')).toBe('/')
    expect(sanitizeCallbackUrl('/proxy-login?callbackUrl=%2Fproxy-login')).toBe('/')
  })
})

describe('buildProxyLoginPath', () => {
  it('encodes the destination', () => {
    expect(buildProxyLoginPath('/library?song=3&x=1')).toBe('/proxy-login?callbackUrl=%2Flibrary%3Fsong%3D3%26x%3D1')
  })
})

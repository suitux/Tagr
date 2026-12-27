// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { readOidcConfig } from './oidc-auth.config'

const REQUIRED = {
  AUTH_OIDC_ISSUER: 'https://auth.example.com/application/o/tagr/',
  AUTH_OIDC_ID: 'id',
  AUTH_OIDC_SECRET: 'secret'
}

const read = (env: Record<string, string>) => readOidcConfig(env as never)

describe('readOidcConfig', () => {
  it('is disabled without any of the required variables', () => {
    expect(read({}).status).toBe('disabled')
    expect(read({ AUTH_OIDC_ISSUER: ' ', AUTH_OIDC_NAME: 'Authentik' }).status).toBe('disabled')
  })

  it.each(Object.keys(REQUIRED))('names %s when only that one is missing', name => {
    expect(read({ ...REQUIRED, [name]: '' })).toEqual({ status: 'invalid', reason: `${name} not set` })
  })

  it.each(['auth.example.com', 'ftp://auth.example.com'])('refuses "%s" as the issuer', issuer => {
    expect(read({ ...REQUIRED, AUTH_OIDC_ISSUER: issuer })).toMatchObject({
      status: 'invalid',
      reason: expect.stringContaining(issuer)
    })
  })

  it('refuses a scope without openid', () => {
    expect(read({ ...REQUIRED, AUTH_OIDC_SCOPE: 'profile groups' }).status).toBe('invalid')
  })

  it('creates no accounts and has no admins by default', () => {
    expect(read(REQUIRED)).toEqual({
      status: 'enabled',
      config: {
        issuer: REQUIRED.AUTH_OIDC_ISSUER,
        clientId: 'id',
        clientSecret: 'secret',
        name: 'SSO',
        scope: 'openid profile email',
        usernameClaim: 'preferred_username',
        adminGroup: null,
        autoCreate: false
      }
    })
  })

  it('reads the optional variables', () => {
    expect(
      read({
        ...REQUIRED,
        AUTH_OIDC_NAME: 'Authentik',
        AUTH_OIDC_SCOPE: 'openid profile groups',
        AUTH_OIDC_USERNAME_CLAIM: 'email',
        AUTH_OIDC_ADMIN_GROUP: 'tagr-admins',
        AUTH_OIDC_AUTO_CREATE: 'True'
      })
    ).toMatchObject({
      config: {
        name: 'Authentik',
        scope: 'openid profile groups',
        usernameClaim: 'email',
        adminGroup: 'tagr-admins',
        autoCreate: true
      }
    })
  })
})

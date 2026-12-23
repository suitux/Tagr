// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const repository = vi.hoisted(() => ({
  createOidcUser: vi.fn(),
  findUserByOidcSubject: vi.fn(),
  findUserByUsername: vi.fn(),
  linkOidcSubject: vi.fn()
}))

vi.mock('@/features/users/users.repository', () => repository)

import { resetOidcConfigForTests } from './oidc-auth.config'
import { readOidcClaims, resolveOidcUser } from './oidc-auth.service'

function configure(env: Record<string, string> = {}) {
  vi.unstubAllEnvs()
  const all = {
    AUTH_USER: 'admin',
    AUTH_OIDC_ISSUER: 'https://auth.example.com',
    AUTH_OIDC_ID: 'id',
    AUTH_OIDC_SECRET: 'secret',
    AUTH_OIDC_ADMIN_GROUP: '',
    AUTH_OIDC_AUTO_CREATE: '',
    AUTH_OIDC_USERNAME_CLAIM: '',
    ...env
  }
  for (const [key, value] of Object.entries(all)) vi.stubEnv(key, value)
  resetOidcConfigForTests()
}

const alice = { id: 7, username: 'alice', role: 'tagger', password: 'hash', oidcSubject: null }

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.resetAllMocks()
  repository.findUserByOidcSubject.mockResolvedValue(null)
  repository.findUserByUsername.mockResolvedValue(null)
  repository.linkOidcSubject.mockResolvedValue(true)
  configure()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  resetOidcConfigForTests()
})

describe('readOidcClaims', () => {
  const idToken = (claims: object) => `header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`

  it('completes userinfo with the ID token, and prefers userinfo', () => {
    expect(
      readOidcClaims({ sub: 's1', preferred_username: 'josé' }, idToken({ sub: 's1', preferred_username: 'old', groups: ['ñ'] }))
    ).toEqual({ sub: 's1', preferred_username: 'josé', groups: ['ñ'] })
  })

  it('survives a missing or unreadable ID token', () => {
    expect(readOidcClaims({ sub: 's1' }, undefined)).toEqual({ sub: 's1' })
    expect(readOidcClaims({ sub: 's1' }, 'not-a-token')).toEqual({ sub: 's1' })
    expect(readOidcClaims(undefined, 'a.%%%.c')).toEqual({})
  })
})

describe('resolveOidcUser', () => {
  describe('admin', () => {
    it('is whoever is in the admin group, whatever their name', async () => {
      configure({ AUTH_OIDC_ADMIN_GROUP: 'tagr-admins' })

      expect(await resolveOidcUser({ sub: 's1', preferred_username: 'alice', groups: ['x', 'tagr-admins'] })).toMatchObject({
        id: 'admin',
        name: 'admin',
        role: 'admin'
      })
      expect(repository.linkOidcSubject).not.toHaveBeenCalled()
    })

    it('is never given by the username, not even by creating the account', async () => {
      configure({ AUTH_OIDC_ADMIN_GROUP: 'tagr-admins', AUTH_OIDC_AUTO_CREATE: 'true' })

      expect(await resolveOidcUser({ sub: 's1', preferred_username: 'admin', groups: ['users'] })).toBeNull()
      expect(repository.createOidcUser).not.toHaveBeenCalled()
    })

    it('does not exist when no group is configured', async () => {
      expect(await resolveOidcUser({ sub: 's1', preferred_username: 'bob', groups: ['', 'null', 'admin'] })).toBeNull()
    })

    it('needs the exact group', async () => {
      configure({ AUTH_OIDC_ADMIN_GROUP: 'tagr-admins' })

      expect(await resolveOidcUser({ sub: 's1', preferred_username: 'bob', groups: 'not-tagr-admins' })).toBeNull()
    })
  })

  it('finds a linked account by subject, even after a rename at the provider', async () => {
    repository.findUserByOidcSubject.mockResolvedValue({ ...alice, oidcSubject: 's1' })

    expect(await resolveOidcUser({ sub: 's1', preferred_username: 'renamed' })).toMatchObject({
      id: '7',
      name: 'alice',
      role: 'tagger'
    })
    expect(repository.findUserByUsername).not.toHaveBeenCalled()
  })

  it('links an existing account the first time', async () => {
    repository.findUserByUsername.mockResolvedValue(alice)

    expect(await resolveOidcUser({ sub: 's1', preferred_username: 'alice' })).toMatchObject({ id: '7', role: 'tagger' })
    expect(repository.linkOidcSubject).toHaveBeenCalledWith(7, 's1')
  })

  it('does not let another identity into a linked account', async () => {
    repository.findUserByUsername.mockResolvedValue({ ...alice, oidcSubject: 's1' })
    repository.linkOidcSubject.mockResolvedValue(false)

    expect(await resolveOidcUser({ sub: 's2', preferred_username: 'alice' })).toBeNull()
  })

  it('creates unknown users only when asked to', async () => {
    expect(await resolveOidcUser({ sub: 's1', preferred_username: 'bob' })).toBeNull()
    expect(repository.createOidcUser).not.toHaveBeenCalled()

    configure({ AUTH_OIDC_AUTO_CREATE: 'true' })
    repository.createOidcUser.mockResolvedValue({ id: 8, username: 'bob', role: 'listener' })

    expect(await resolveOidcUser({ sub: 's1', preferred_username: 'bob' })).toMatchObject({ id: '8', role: 'listener' })
    expect(repository.createOidcUser).toHaveBeenCalledWith('bob', 's1')
  })

  it('takes the username from the configured claim, but not from an unverified email', async () => {
    configure({ AUTH_OIDC_USERNAME_CLAIM: 'email' })
    repository.findUserByUsername.mockResolvedValue(alice)

    expect(await resolveOidcUser({ sub: 's1', email: 'a@example.com', email_verified: false })).toBeNull()
    expect(repository.findUserByUsername).not.toHaveBeenCalled()

    expect(await resolveOidcUser({ sub: 's1', email: 'a@example.com' })).not.toBeNull()
    expect(repository.findUserByUsername).toHaveBeenCalledWith('a@example.com')
  })

  it.each([{}, { sub: '' }, { sub: 's1' }, { sub: 's1', preferred_username: '  ' }, { preferred_username: 'alice' }])(
    'rejects incomplete claims: %j',
    async claims => {
      repository.findUserByUsername.mockResolvedValue(alice)
      expect(await resolveOidcUser(claims)).toBeNull()
      expect(repository.linkOidcSubject).not.toHaveBeenCalled()
    }
  )
})

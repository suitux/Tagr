// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

const { nextAuth, resolveOidcUser } = vi.hoisted(() => ({
  nextAuth: vi.fn<(config: unknown) => object>(() => ({})),
  resolveOidcUser: vi.fn()
}))

vi.mock('next-auth', () => ({ default: nextAuth }))
vi.mock('next-auth/providers/credentials', () => ({ default: (options: unknown) => options }))
vi.mock('@/features/users/users.repository', () => ({ findUserByUsername: vi.fn() }))
vi.mock('@/features/oidc-auth/oidc-auth.service', () => ({ readOidcClaims: vi.fn(), resolveOidcUser }))

import './auth'

type SignInCallback = (params: { user: object; account: object; profile: object }) => Promise<boolean | string>
const { signIn } = (nextAuth.mock.calls[0][0] as { callbacks: { signIn: SignInCallback } }).callbacks

describe('signIn callback', () => {
  it('turns the OpenID Connect user into the Tagr one, without the picture of the provider', async () => {
    resolveOidcUser.mockResolvedValue({ id: '7', name: 'alice', role: 'tagger' })
    const user = { id: 'random', name: 'Alice', image: 'data:image/png;base64,AAAA' }

    expect(await signIn({ user, account: { provider: 'oidc' }, profile: {} })).toBe(true)
    expect(user).toMatchObject({ id: '7', name: 'alice', role: 'tagger', image: null })
  })
})

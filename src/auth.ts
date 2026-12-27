import bcrypt from 'bcryptjs'
import NextAuth from 'next-auth'
import type { Provider } from 'next-auth/providers'
import Credentials from 'next-auth/providers/credentials'
import { getOidcConfig } from '@/features/oidc-auth/oidc-auth.config'
import { OIDC_PROVIDER_ID } from '@/features/oidc-auth/oidc-login'
import { readOidcClaims, resolveOidcUser } from '@/features/oidc-auth/oidc-auth.service'
import { getTrustedProxyUsername, resolveProxyUser } from '@/features/proxy-auth/proxy-auth.service'
import { PROXY_LOGIN_UNKNOWN_USER_PATH } from '@/features/proxy-auth/proxy-login-url'
import { AuthMethod, UserRole } from '@/features/users/domain'
import { buildAdminSessionUser, buildSessionUser } from '@/features/users/lib/session-user'
import { findUserByUsername } from '@/features/users/users.repository'

export const PROXY_PROVIDER_ID = 'proxy'

const AUTH_METHODS: Record<string, AuthMethod> = {
  [PROXY_PROVIDER_ID]: 'proxy',
  [OIDC_PROVIDER_ID]: 'oidc'
}

/** The OpenID Connect provider, only there when AUTH_OIDC_* is configured */
function oidcProviders(): Provider[] {
  const config = getOidcConfig()
  if (!config) return []

  return [
    {
      id: OIDC_PROVIDER_ID,
      name: config.name,
      type: 'oidc',
      issuer: config.issuer,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      authorization: { params: { scope: config.scope } },
      checks: ['pkce', 'state', 'nonce'],
      // Ask userinfo for the profile. The ID token is still required and validated; see readOidcClaims()
      idToken: false
    }
  ]
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    Credentials({
      name: 'Credentials',
      credentials: {
        username: { label: 'Username', type: 'text' },
        password: { label: 'Password', type: 'password' }
      },
      async authorize(credentials) {
        const username = credentials?.username as string
        const password = credentials?.password as string

        if (!username || !password) {
          return null
        }

        // Check admin from env vars
        const authUser = process.env.AUTH_USER
        const authPassword = process.env.AUTH_PASSWORD

        if (authUser && authPassword && username === authUser && password === authPassword) {
          return buildAdminSessionUser(authUser)
        }

        // Check database users (tagger / listener)
        const user = await findUserByUsername(username)
        // No password: the account only signs in through single sign-on
        if (!user?.password) return null

        const valid = await bcrypt.compare(password, user.password)
        if (!valid) return null

        return buildSessionUser(user)
      }
    }),
    // Trusted-header login (AUTH_PROXY_HEADER): the reverse proxy already authenticated the user, so there is no
    // password. This endpoint is as public as the one above, hence the peer check is repeated in here rather than
    // left to whoever redirects to it.
    Credentials({
      id: PROXY_PROVIDER_ID,
      name: 'Reverse proxy',
      credentials: {},
      async authorize(_credentials, request) {
        const username = getTrustedProxyUsername(request.headers)
        if (!username) return null

        return resolveProxyUser(username)
      }
    }),
    ...oidcProviders()
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider !== OIDC_PROVIDER_ID) return true

      const tagrUser = await resolveOidcUser(readOidcClaims(profile, account.id_token))
      if (!tagrUser) return PROXY_LOGIN_UNKNOWN_USER_PATH

      // Auth.js gives OAuth users a random id, and without a database adapter this same object is what the jwt
      // callback receives next. The picture is dropped: Tagr shows none, and an inline one would not fit in the cookie
      Object.assign(user, tagrUser, { image: null })
      return true
    },
    async jwt({ token, user, account }) {
      if (user) {
        token.role = user.role
        token.userId = user.id
        token.authMethod = AUTH_METHODS[account?.provider ?? ''] ?? 'credentials'
      }

      if (!token.role) {
        return null
      }

      return token
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = token.role as UserRole
        session.user.id = token.userId as string
        // Sessions older than the trusted-header login carry no method: they were all made with a password
        session.user.authMethod = (token.authMethod ?? 'credentials') as AuthMethod
      }
      return session
    }
  },
  pages: {
    signIn: '/login',
    // Where a failed OpenID Connect login lands, with `?error=`
    error: '/login'
  },
  session: {
    strategy: 'jwt'
  },
  trustHost: true
})

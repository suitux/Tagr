import bcrypt from 'bcryptjs'
import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import {
  buildAdminSessionUser,
  buildSessionUser,
  getTrustedProxyUsername,
  resolveProxyUser
} from '@/features/proxy-auth/proxy-auth.service'
import { AuthMethod, UserRole } from '@/features/users/domain'
import { findUserByUsername } from '@/features/users/users.repository'

export const PROXY_PROVIDER_ID = 'proxy'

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
        if (!user) return null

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
    })
  ],
  callbacks: {
    async jwt({ token, user, account }) {
      if (user) {
        token.role = user.role
        token.userId = user.id
        token.authMethod = account?.provider === PROXY_PROVIDER_ID ? 'proxy' : 'credentials'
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
    signIn: '/login'
  },
  session: {
    strategy: 'jwt'
  },
  trustHost: true
})

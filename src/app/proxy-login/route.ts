import { AuthError } from 'next-auth'
import { redirect } from 'next/navigation'
import type { NextRequest } from 'next/server'
import { auth, PROXY_PROVIDER_ID, signIn, signOut } from '@/auth'
import { getTrustedProxyUsername, resolveProxyUser } from '@/features/proxy-auth/proxy-auth.service'
import { PROXY_LOGIN_UNKNOWN_USER_PATH, sanitizeCallbackUrl } from '@/features/proxy-auth/proxy-login-url'

export const dynamic = 'force-dynamic'

/**
 * Opens the session for the user the reverse proxy vouches for (AUTH_PROXY_HEADER). `proxy.ts` sends unauthenticated
 * requests here; the header and the peer address are checked again by the `proxy` provider itself.
 */
export async function GET(request: NextRequest) {
  const redirectTo = sanitizeCallbackUrl(request.nextUrl.searchParams.get('callbackUrl'))

  // Looked up here first only to spare the log: a sign-in that Auth.js rejects is reported there as an error,
  // stack trace included. The provider runs the very same checks again.
  const username = getTrustedProxyUsername(request.headers)
  const user = username ? await resolveProxyUser(username) : null

  if (user) {
    try {
      // Redirects (throws) on success
      await signIn(PROXY_PROVIDER_ID, { redirectTo })
    } catch (error) {
      if (!(error instanceof AuthError)) throw error
    }
  }

  // A session left over from another user must not survive this, and the login page has to be reachable to fall
  // back to a password.
  if (await auth()) {
    await signOut({ redirect: false })
  }

  // Only someone the proxy vouched for is told that the account is missing
  redirect(username ? PROXY_LOGIN_UNKNOWN_USER_PATH : '/login')
}

import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { auth } from '@/auth'
import { getTrustedProxyUsername } from '@/features/proxy-auth/proxy-auth.service'
import { buildProxyLoginPath, PROXY_LOGIN_PATH } from '@/features/proxy-auth/proxy-login-url'

export async function proxy(request: NextRequest) {
  const session = await auth()
  const isLoggedIn = !!session
  const { pathname, search } = request.nextUrl
  const isOnLoginPage = pathname === '/login'
  const isAuthRoute = pathname.startsWith('/api/auth') || pathname === PROXY_LOGIN_PATH
  const isShareRoute = pathname.startsWith('/share/') || pathname.startsWith('/api/share/')

  if (isAuthRoute || isShareRoute) {
    return NextResponse.next()
  }

  // Trusted-header login: null unless AUTH_PROXY_HEADER is configured and the request comes from the proxy
  const proxyUser = getTrustedProxyUsername(request.headers)

  if (proxyUser && request.method === 'GET') {
    // Never automatic on the login page: that is where a failed header login lands, and where a password still works
    const needsSession = !isLoggedIn && !isOnLoginPage
    // Someone else signed in at the proxy. Sessions opened with a password are left alone.
    const isAnotherUser = session?.user.authMethod === 'proxy' && session.user.name !== proxyUser

    if (needsSession || isAnotherUser) {
      const callbackUrl = isOnLoginPage ? '/' : `${pathname}${search}`
      return NextResponse.redirect(new URL(buildProxyLoginPath(callbackUrl), request.url))
    }
  }

  if (isOnLoginPage && isLoggedIn) {
    return NextResponse.redirect(new URL('/', request.url))
  }

  if (!isOnLoginPage && !isLoggedIn) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  return NextResponse.next()
}

export const config = {
  // `api/uploads` is left out because the proxy buffers request bodies in memory and cuts them at 10 MB
  // (`proxyClientMaxBodySize`); that route authenticates itself with `requireRole`.
  matcher: [
    '/((?!api/uploads$|_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'
  ]
}

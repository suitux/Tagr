// Isomorphic on purpose: the login page (client) reads the error param too

export const PROXY_LOGIN_PATH = '/proxy-login'

/**
 * `/login?sso=unknownUser`: the proxy named a user that has no Tagr account. Deliberately not `?error=`: with
 * `redirect: false`, next-auth's client `signIn()` reads `error` from the URL it returns to, which defaults to the
 * current page, and would report a successful password login as failed.
 */
export const PROXY_LOGIN_NOTICE_PARAM = 'sso'
export const PROXY_LOGIN_UNKNOWN_USER = 'unknownUser'

export const PROXY_LOGIN_UNKNOWN_USER_PATH = `/login?${PROXY_LOGIN_NOTICE_PARAM}=${PROXY_LOGIN_UNKNOWN_USER}`

/** Only same-origin paths are followed after signing in: `//host` and `/\host` leave the site. */
export function sanitizeCallbackUrl(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/'
  if (value === PROXY_LOGIN_PATH || value.startsWith(`${PROXY_LOGIN_PATH}?`)) return '/'

  return value
}

export function buildProxyLoginPath(callbackUrl: string): string {
  return `${PROXY_LOGIN_PATH}?callbackUrl=${encodeURIComponent(sanitizeCallbackUrl(callbackUrl))}`
}

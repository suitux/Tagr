export type UserRole = 'admin' | 'tagger' | 'listener'

/**
 * How the session was opened: with a password, vouched for by the reverse proxy (AUTH_PROXY_HEADER) or through the
 * OpenID Connect provider (AUTH_OIDC_*)
 */
export type AuthMethod = 'credentials' | 'proxy' | 'oidc'

export interface UserPublic {
  id: number
  username: string
  role: UserRole
  /** False for accounts that only sign in through single sign-on */
  hasPassword: boolean
  /** Whether an OpenID Connect identity is linked to the account */
  oidcLinked: boolean
  createdAt: string
  updatedAt: string
}

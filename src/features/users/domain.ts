export type UserRole = 'admin' | 'tagger' | 'listener'

/** How the session was opened: with a password, or vouched for by the reverse proxy (AUTH_PROXY_HEADER) */
export type AuthMethod = 'credentials' | 'proxy'

export interface UserPublic {
  id: number
  username: string
  role: UserRole
  createdAt: string
  updatedAt: string
}

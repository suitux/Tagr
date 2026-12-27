import type { User as SessionUser } from 'next-auth'
import { UserRole } from '@/features/users/domain'

/** Tagr has no email of its own. Behind some proxies (Cloudflare Access, oauth2-proxy) the username already is one. */
const localEmail = (username: string) => (username.includes('@') ? username : `${username}@local`)

export function buildAdminSessionUser(username: string): SessionUser {
  return { id: 'admin', name: username, email: localEmail(username), role: 'admin' }
}

export function buildSessionUser(user: { id: number; username: string; role: string }): SessionUser {
  return {
    id: String(user.id),
    name: user.username,
    email: localEmail(user.username),
    role: user.role as UserRole
  }
}

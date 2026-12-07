import { isIP } from 'node:net'
import type { User as SessionUser } from 'next-auth'
import { UserRole } from '@/features/users/domain'
import { findUserByUsername } from '@/features/users/users.repository'
import { getPeerNonce, PEER_HEADER } from './peer-ip-stamp'
import { getProxyAuthConfig } from './proxy-auth.config'

const IPV4_MAPPED_PREFIX = '::ffff:'

/** The address of whoever opened the connection, or null when the stamp is missing or was not written by us. */
export function readPeerIp(headers: Headers): string | null {
  const nonce = getPeerNonce()
  const stamp = headers.get(PEER_HEADER)
  if (!nonce || !stamp) return null

  const prefix = `${nonce}:`
  if (!stamp.startsWith(prefix)) return null

  let address = stamp.slice(prefix.length)

  // Drop the zone of a link-local address (fe80::1%eth0)
  const zone = address.indexOf('%')
  if (zone !== -1) address = address.slice(0, zone)

  // A dual-stack socket reports IPv4 peers as ::ffff:172.18.0.2
  if (address.toLowerCase().startsWith(IPV4_MAPPED_PREFIX) && isIP(address.slice(IPV4_MAPPED_PREFIX.length)) === 4) {
    address = address.slice(IPV4_MAPPED_PREFIX.length)
  }

  return isIP(address) ? address : null
}

const warnedPeers = new Set<string>()

function warnUntrustedPeer(peer: string | null) {
  const key = peer ?? 'unknown'
  if (warnedPeers.has(key) || warnedPeers.size >= 50) return
  warnedPeers.add(key)

  console.warn(
    peer
      ? `[proxy-auth] Ignoring the sign-in header from ${peer}: that address is not in AUTH_PROXY_ALLOWED_IPS`
      : '[proxy-auth] Ignoring the sign-in header: the address of the peer could not be determined'
  )
}

/**
 * The username the reverse proxy vouches for, or null. It is only believed when the feature is configured, the
 * connection comes from an allow-listed address and the header is not empty. Both `proxy.ts` and the `proxy`
 * credentials provider go through here, so the sign-in endpoint is as strict as the redirect that leads to it.
 */
export function getTrustedProxyUsername(headers: Headers): string | null {
  const config = getProxyAuthConfig()
  if (!config) return null

  const username = headers.get(config.header)?.trim()
  if (!username) return null

  const peer = readPeerIp(headers)

  if (!peer || !config.allowedPeers.check(peer, isIP(peer) === 6 ? 'ipv6' : 'ipv4')) {
    warnUntrustedPeer(peer)
    return null
  }

  return username
}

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

/** Maps a proxy username onto a Tagr account. Unknown names get nothing: accounts are never created here. */
export async function resolveProxyUser(username: string): Promise<SessionUser | null> {
  const adminUser = process.env.AUTH_USER

  if (adminUser && username === adminUser) {
    return buildAdminSessionUser(adminUser)
  }

  const user = await findUserByUsername(username)
  return user ? buildSessionUser(user) : null
}

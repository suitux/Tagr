import type { User as SessionUser } from 'next-auth'
import { buildAdminSessionUser, buildSessionUser } from '@/features/users/lib/session-user'
import {
  createOidcUser,
  findUserByOidcSubject,
  findUserByUsername,
  linkOidcSubject
} from '@/features/users/users.repository'
import { getOidcConfig, type OidcConfig } from './oidc-auth.config'

export type OidcClaims = Record<string, unknown>

function decodeIdToken(idToken: string | undefined): OidcClaims {
  const payload = idToken?.split('.')[1]
  if (!payload) return {}

  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as OidcClaims
  } catch {
    return {}
  }
}

/**
 * Providers disagree on where the interesting claims go: Authelia only answers them in userinfo, Entra ID only puts
 * the groups in the ID token. So both are read, and userinfo wins. The ID token is not verified here: Auth.js has
 * already validated it, and checked that both name the same subject, by the time a callback runs.
 */
export function readOidcClaims(userinfo: OidcClaims | undefined, idToken: string | undefined): OidcClaims {
  return { ...decodeIdToken(idToken), ...userinfo }
}

function readGroups(claims: OidcClaims): string[] {
  const { groups } = claims
  if (typeof groups === 'string') return [groups]
  return Array.isArray(groups) ? groups.filter(group => typeof group === 'string') : []
}

function readUsername(claims: OidcClaims, { usernameClaim }: OidcConfig): string | null {
  const value = claims[usernameClaim]
  return typeof value === 'string' ? value.trim() || null : null
}

/** Some providers (AWS Cognito) send the boolean as a string. A missing claim vouches for nothing. */
function isEmailVerified({ email_verified: verified }: OidcClaims): boolean {
  return verified === true || verified === 'true'
}

/**
 * `sub` is only unique within its issuer: after a change of provider the same one may be somebody else. The issuer is
 * normalized the way discovery compares it, so adding or removing the final slash of a bare host keeps the links.
 */
function buildLinkedSubject({ issuer }: OidcConfig, subject: string): string {
  return `${new URL(issuer).href}|${subject}`
}

function reject(reason: string): null {
  console.warn(`[oidc] Sign-in rejected: ${reason}`)
  return null
}

/**
 * Maps the identity of the provider onto a Tagr account, or null when it has none.
 *
 * The username only matters the first time: from then on the account is found by `sub`, which never changes, while
 * some providers let people rename themselves. For the same reason a username never makes anyone admin, only the
 * group does.
 */
export async function resolveOidcUser(claims: OidcClaims): Promise<SessionUser | null> {
  const config = getOidcConfig()
  if (!config) return null

  const subject = claims.sub
  if (typeof subject !== 'string' || !subject) return reject('the provider sent no "sub" claim')

  const adminUser = process.env.AUTH_USER

  if (adminUser && config.adminGroup && readGroups(claims).includes(config.adminGroup)) {
    return buildAdminSessionUser(adminUser)
  }

  const linkedSubject = buildLinkedSubject(config, subject)
  const linkedUser = await findUserByOidcSubject(linkedSubject)
  if (linkedUser) return buildSessionUser(linkedUser)

  const username = readUsername(claims, config)

  if (!username) {
    return reject(`no usable "${config.usernameClaim}" claim (AUTH_OIDC_USERNAME_CLAIM)`)
  }

  // An address nobody has verified may belong to somebody else
  if (config.usernameClaim === 'email' && !isEmailVerified(claims)) {
    return reject(`the provider does not say that "${username}" is verified ("email_verified" claim)`)
  }

  if (username === adminUser) {
    return reject(`"${username}" is the AUTH_USER admin, and only members of AUTH_OIDC_ADMIN_GROUP sign in as admin`)
  }

  const user = await findUserByUsername(username)

  if (user) {
    if (await linkOidcSubject(user.id, linkedSubject)) return buildSessionUser(user)

    // It may have been this same person, signing in twice at once
    const justLinkedUser = await findUserByOidcSubject(linkedSubject)
    if (justLinkedUser) return buildSessionUser(justLinkedUser)

    return reject(`"${username}" is already linked to another identity. Unlink it in Settings, Users`)
  }

  if (!config.autoCreate) {
    return reject(`there is no account named "${username}" and AUTH_OIDC_AUTO_CREATE is not on`)
  }

  try {
    return buildSessionUser(await createOidcUser(username, linkedSubject))
  } catch (error) {
    // Same as above: the other sign-in may have created the account in the meantime
    const justCreatedUser = await findUserByOidcSubject(linkedSubject)
    if (justCreatedUser) return buildSessionUser(justCreatedUser)
    throw error
  }
}

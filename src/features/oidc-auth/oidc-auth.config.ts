import { getProxyAuthConfig } from '@/features/proxy-auth/proxy-auth.config'

export interface OidcConfig {
  issuer: string
  clientId: string
  clientSecret: string
  /** Shown on the login button */
  name: string
  scope: string
  /** Claim that holds the Tagr username */
  usernameClaim: string
  /** Members of this group sign in as the AUTH_USER admin. Without it nobody becomes admin through the provider. */
  adminGroup: string | null
  /** Whether an unknown user gets a listener account on their first sign-in */
  autoCreate: boolean
}

type OidcConfigResult =
  | { status: 'disabled' }
  | { status: 'invalid'; reason: string }
  | { status: 'enabled'; config: OidcConfig }

const REQUIRED_VARIABLES = ['AUTH_OIDC_ISSUER', 'AUTH_OIDC_ID', 'AUTH_OIDC_SECRET'] as const

const DEFAULT_NAME = 'SSO'
const DEFAULT_SCOPE = 'openid profile email'
const DEFAULT_USERNAME_CLAIM = 'preferred_username'

function isHttpUrl(value: string): boolean {
  return URL.canParse(value) && ['http:', 'https:'].includes(new URL(value).protocol)
}

export function readOidcConfig(env: NodeJS.ProcessEnv = process.env): OidcConfigResult {
  const [issuer, clientId, clientSecret] = REQUIRED_VARIABLES.map(name => env[name]?.trim())

  if (!issuer && !clientId && !clientSecret) return { status: 'disabled' }

  if (!issuer || !clientId || !clientSecret) {
    const missing = REQUIRED_VARIABLES.filter(name => !env[name]?.trim())
    return { status: 'invalid', reason: `${missing.join(' and ')} not set` }
  }

  if (!isHttpUrl(issuer)) {
    return { status: 'invalid', reason: `AUTH_OIDC_ISSUER: "${issuer}" is not a URL` }
  }

  const scope = env.AUTH_OIDC_SCOPE?.trim() || DEFAULT_SCOPE

  if (!scope.split(/\s+/).includes('openid')) {
    return { status: 'invalid', reason: 'AUTH_OIDC_SCOPE has to include "openid"' }
  }

  return {
    status: 'enabled',
    config: {
      issuer,
      clientId,
      clientSecret,
      name: env.AUTH_OIDC_NAME?.trim() || DEFAULT_NAME,
      scope,
      usernameClaim: env.AUTH_OIDC_USERNAME_CLAIM?.trim() || DEFAULT_USERNAME_CLAIM,
      adminGroup: env.AUTH_OIDC_ADMIN_GROUP?.trim() || null,
      autoCreate: env.AUTH_OIDC_AUTO_CREATE?.trim().toLowerCase() === 'true'
    }
  }
}

let cached: OidcConfigResult | undefined

export function getOidcConfig(): OidcConfig | null {
  cached ??= readOidcConfig()
  return cached.status === 'enabled' ? cached.config : null
}

export function getOidcConfigProblem(): string | null {
  cached ??= readOidcConfig()
  return cached.status === 'invalid' ? cached.reason : null
}

/** An account without a password is only of use when there is another way to sign in to it. */
export function isSingleSignOnEnabled(): boolean {
  return getOidcConfig() !== null || getProxyAuthConfig() !== null
}

export function resetOidcConfigForTests(): void {
  cached = undefined
}

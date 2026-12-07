import { BlockList, isIP } from 'node:net'

export interface ProxyAuthConfig {
  /** Lower-cased name of the header carrying the username, e.g. `remote-user` */
  header: string
  allowedPeers: BlockList
}

type ProxyAuthConfigResult =
  | { status: 'disabled' }
  | { status: 'invalid'; reason: string }
  | { status: 'enabled'; config: ProxyAuthConfig }

const family = (address: string) => (isIP(address) === 6 ? 'ipv6' : 'ipv4')

/** Parses `172.16.0.0/12,10.0.0.5,fd00::/8`. Returns the first entry that is not an IP or a CIDR, if any. */
export function parseAllowedPeers(value: string): { allowedPeers: BlockList; entries: number; invalid?: string } {
  const allowedPeers = new BlockList()
  let entries = 0

  for (const raw of value.split(',')) {
    const entry = raw.trim()
    if (!entry) continue

    const [address, prefix, ...rest] = entry.split('/')

    if (!isIP(address) || rest.length > 0) {
      return { allowedPeers, entries, invalid: entry }
    }

    if (prefix === undefined) {
      allowedPeers.addAddress(address, family(address))
    } else {
      const bits = Number(prefix)
      const maxBits = isIP(address) === 6 ? 128 : 32

      if (!/^\d+$/.test(prefix) || bits > maxBits) {
        return { allowedPeers, entries, invalid: entry }
      }

      allowedPeers.addSubnet(address, bits, family(address))
    }

    entries++
  }

  return { allowedPeers, entries }
}

export function readProxyAuthConfig(env: NodeJS.ProcessEnv = process.env): ProxyAuthConfigResult {
  const header = env.AUTH_PROXY_HEADER?.trim().toLowerCase()
  if (!header) return { status: 'disabled' }

  const allowedIps = env.AUTH_PROXY_ALLOWED_IPS?.trim()
  if (!allowedIps) {
    return { status: 'invalid', reason: 'AUTH_PROXY_HEADER is set but AUTH_PROXY_ALLOWED_IPS is empty' }
  }

  const { allowedPeers, entries, invalid } = parseAllowedPeers(allowedIps)

  if (invalid) {
    return { status: 'invalid', reason: `AUTH_PROXY_ALLOWED_IPS: "${invalid}" is not an IP address or a CIDR range` }
  }

  if (entries === 0) {
    return { status: 'invalid', reason: 'AUTH_PROXY_ALLOWED_IPS has no addresses' }
  }

  return { status: 'enabled', config: { header, allowedPeers } }
}

let cached: ProxyAuthConfigResult | undefined

/** The trusted-header login is off unless both variables are set and valid: there is no "trust everyone" mode. */
export function getProxyAuthConfig(): ProxyAuthConfig | null {
  cached ??= readProxyAuthConfig()
  return cached.status === 'enabled' ? cached.config : null
}

export function getProxyAuthConfigProblem(): string | null {
  cached ??= readProxyAuthConfig()
  return cached.status === 'invalid' ? cached.reason : null
}

export function resetProxyAuthConfigForTests(): void {
  cached = undefined
}

export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  // `next build` loads instrumentation too, and there is no database to read there
  if (process.env.NEXT_PHASE === 'phase-production-build') return

  // Has to be in place before the first request: the trusted-header login reads the peer address it stamps
  const { getProxyAuthConfig, getProxyAuthConfigProblem } = await import('@/features/proxy-auth/proxy-auth.config')
  const proxyAuthProblem = getProxyAuthConfigProblem()

  if (proxyAuthProblem) {
    console.warn(`[proxy-auth] Trusted-header login is disabled: ${proxyAuthProblem}`)
  } else if (getProxyAuthConfig()) {
    const { installPeerIpStamp } = await import('@/features/proxy-auth/peer-ip-stamp')
    installPeerIpStamp()
  }

  const { getOidcConfigProblem } = await import('@/features/oidc-auth/oidc-auth.config')
  const oidcProblem = getOidcConfigProblem()
  if (oidcProblem) console.warn(`[oidc] OpenID Connect login is disabled: ${oidcProblem}`)

  const { startTrashScheduler } = await import('@/features/trash/trash-scheduler')
  startTrashScheduler()

  const { startUploadsScheduler } = await import('@/features/uploads/uploads-scheduler')
  startUploadsScheduler()

  const { startTranscodeScheduler } = await import('@/features/transcoding/transcode-scheduler')
  startTranscodeScheduler()

  if (process.env.NODE_ENV !== 'production' && process.env.TAGR_INSIGHTS_DEBUG !== '1') return

  const { startInsightsScheduler } = await import('@/features/insights/insights-scheduler')
  startInsightsScheduler()
}

import { Suspense } from 'react'
import { getOidcConfig } from '@/features/oidc-auth/oidc-auth.config'
import { LoginForm } from './login-form'

// AUTH_OIDC_* is read when the container starts, so the page cannot be prerendered by `next build`
export const dynamic = 'force-dynamic'

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm oidcName={getOidcConfig()?.name ?? null} />
    </Suspense>
  )
}

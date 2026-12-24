'use client'

import { useEffect, useState } from 'react'
import { signIn } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { useRouter, useSearchParams } from 'next/navigation'
import NextImage from 'next/image'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { OIDC_PROVIDER_ID } from '@/features/oidc-auth/oidc-login'
import { PROXY_LOGIN_NOTICE_PARAM, PROXY_LOGIN_UNKNOWN_USER } from '@/features/proxy-auth/proxy-login-url'

interface LoginFormProps {
  /** Name of the OpenID Connect provider, or null when it is not configured */
  oidcName: string | null
}

export function LoginForm({ oidcName }: LoginFormProps) {
  const t = useTranslations('login')
  const searchParams = useSearchParams()
  // Set when the reverse proxy (/proxy-login) or the OpenID Connect provider named a user that has no Tagr account
  const isSsoUserUnknown = searchParams.get(PROXY_LOGIN_NOTICE_PARAM) === PROXY_LOGIN_UNKNOWN_USER
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  // Set by Auth.js when the OpenID Connect login could not be completed (`pages.error`)
  const hasSsoFailed = searchParams.has('error')
  const [error, setError] = useState(() => {
    if (isSsoUserUnknown) return t('proxyUserUnknown')
    return hasSsoFailed ? t('ssoError') : ''
  })
  const [isLoading, setIsLoading] = useState(false)
  const [isRedirecting, setIsRedirecting] = useState(false)
  const router = useRouter()

  useEffect(() => {
    // Going back from the provider may restore this page as it was left, with the buttons disabled
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setIsRedirecting(false)
    }

    window.addEventListener('pageshow', handlePageShow)
    return () => window.removeEventListener('pageshow', handlePageShow)
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setIsLoading(true)

    try {
      const result = await signIn('credentials', {
        username,
        password,
        redirect: false,
        // Defaults to the current URL, whose `?error=` would be read as the result of this sign-in
        redirectTo: '/'
      })

      if (result?.error) {
        setError(t('invalidCredentials'))
      } else {
        router.push('/')
        router.refresh()
      }
    } catch {
      setError(t('genericError'))
    } finally {
      setIsLoading(false)
    }
  }

  const handleOidcSignIn = async () => {
    setError('')
    setIsRedirecting(true)

    try {
      // Leaves the page
      await signIn(OIDC_PROVIDER_ID, { redirectTo: '/' })
    } catch {
      setError(t('genericError'))
      setIsRedirecting(false)
    }
  }

  return (
    <div className='flex min-h-screen items-center justify-center bg-background font-sans'>
      <Card className='w-full max-w-sm'>
        <CardHeader className='text-center'>
          <NextImage src='/icons/tagr-logo.webp' alt='Tagr' width={48} height={48} className='mx-auto rounded-xl mb-2' unoptimized />
          <CardTitle className='text-2xl'>{t('title')}</CardTitle>
          <CardDescription>{t('description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className='flex flex-col gap-6'>
            <div className='flex flex-col gap-2'>
              <Label htmlFor='username'>{t('username')}</Label>
              <Input
                id='username'
                type='text'
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder={t('usernamePlaceholder')}
                required
              />
            </div>

            <div className='flex flex-col gap-2'>
              <Label htmlFor='password'>{t('password')}</Label>
              <Input
                id='password'
                type='password'
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder={t('passwordPlaceholder')}
                required
              />
            </div>

            {error && <p className='text-sm text-destructive'>{error}</p>}

            <Button type='submit' disabled={isLoading || isRedirecting} className='mt-2 w-full'>
              {isLoading ? t('submitting') : t('submit')}
            </Button>
          </form>

          {oidcName && (
            <>
              <div className='my-6 flex items-center gap-3'>
                <Separator className='flex-1' />
                <span className='text-xs text-muted-foreground'>{t('or')}</span>
                <Separator className='flex-1' />
              </div>
              <Button
                type='button'
                variant='outline'
                className='w-full'
                disabled={isLoading || isRedirecting}
                onClick={handleOidcSignIn}>
                {t('signInWith', { provider: oidcName })}
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const { mockSignIn, search, mockPush } = vi.hoisted(() => ({
  mockSignIn: vi.fn(),
  search: { value: '' },
  mockPush: vi.fn()
}))

vi.mock('next-auth/react', () => ({ signIn: (...args: unknown[]) => mockSignIn(...args) }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search.value)
}))

import { LoginForm } from './login-form'

beforeEach(() => {
  vi.clearAllMocks()
  search.value = ''
})

describe('LoginForm', () => {
  it('has no single sign-on button unless a provider is configured', () => {
    render(<LoginForm oidcName={null} />)

    expect(screen.getAllByRole('button')).toHaveLength(1)
  })

  it('signs in through the provider, next to the password form', async () => {
    render(<LoginForm oidcName='Authentik' />)

    expect(screen.getByLabelText('login.password')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /signInWith/ }))

    expect(mockSignIn).toHaveBeenCalledWith('oidc', { redirectTo: '/' })
  })

  it('can be used again when the browser restores the page on the way back', async () => {
    render(<LoginForm oidcName='Authentik' />)
    const button = screen.getByRole('button', { name: /signInWith/ })

    await userEvent.click(button)
    expect(button).toBeDisabled()

    act(() => {
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    })
    expect(button).toBeEnabled()
  })

  it('explains a failed single sign-on', () => {
    search.value = 'error=Configuration'
    render(<LoginForm oidcName='Authentik' />)

    expect(screen.getByText('login.ssoError')).toBeInTheDocument()
  })

  it('explains that the user has no account', () => {
    search.value = 'sso=unknownUser'
    render(<LoginForm oidcName='Authentik' />)

    expect(screen.getByText('login.proxyUserUnknown')).toBeInTheDocument()
  })

  it('does not carry the error of the URL into a password login', async () => {
    search.value = 'error=Configuration'
    mockSignIn.mockResolvedValue({})
    render(<LoginForm oidcName='Authentik' />)

    await userEvent.type(screen.getByLabelText('login.username'), 'alice')
    await userEvent.type(screen.getByLabelText('login.password'), 'secret')
    await userEvent.click(screen.getByRole('button', { name: 'login.submit' }))

    expect(mockSignIn).toHaveBeenCalledWith('credentials', expect.objectContaining({ redirectTo: '/' }))
    expect(mockPush).toHaveBeenCalledWith('/')
  })
})

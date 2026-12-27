import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { UserPublic } from '@/features/users/domain'

const mockConfirm = vi.fn()
vi.mock('@/contexts/alert-dialog-context', () => ({
  useAlertDialog: () => ({ confirm: mockConfirm })
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() }
}))

const { mockUseUsers, mockCreateMutate, mockUpdateMutate, mockDeleteMutate } = vi.hoisted(() => ({
  mockUseUsers: vi.fn(),
  mockCreateMutate: vi.fn(),
  mockUpdateMutate: vi.fn(),
  mockDeleteMutate: vi.fn()
}))

vi.mock('@/features/users/hooks/use-users', () => ({
  useUsers: () => mockUseUsers()
}))

vi.mock('@/features/users/hooks/use-create-user', () => ({
  useCreateUser: () => ({ mutate: mockCreateMutate, isPending: false })
}))

vi.mock('@/features/users/hooks/use-update-user', () => ({
  useUpdateUser: () => ({ mutate: mockUpdateMutate, isPending: false })
}))

vi.mock('@/features/users/hooks/use-delete-user', () => ({
  useDeleteUser: () => ({ mutate: mockDeleteMutate, isPending: false })
}))

import { UsersSettings } from './users-settings'

const mockUsers: UserPublic[] = [
  { id: 1, username: 'alice', role: 'tagger', hasPassword: true, oidcLinked: false, createdAt: '2024-01-01', updatedAt: '2024-01-01' },
  { id: 2, username: 'bob', role: 'listener', hasPassword: false, oidcLinked: true, createdAt: '2024-01-02', updatedAt: '2024-01-02' }
]

function renderUsersSettings() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })

  render(
    <QueryClientProvider client={queryClient}>
      <UsersSettings />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('UsersSettings', () => {
  it('shows loading state', () => {
    mockUseUsers.mockReturnValue({ data: undefined, isLoading: true })

    renderUsersSettings()

    expect(screen.getByText('users.title')).toBeInTheDocument()
  })

  it('shows empty state when no users', () => {
    mockUseUsers.mockReturnValue({ data: { users: [], passwordOptional: false }, isLoading: false })

    renderUsersSettings()

    expect(screen.getByText('users.noUsers')).toBeInTheDocument()
  })

  it('shows user table when users exist', () => {
    mockUseUsers.mockReturnValue({ data: { users: mockUsers, passwordOptional: false }, isLoading: false })

    renderUsersSettings()

    expect(screen.getByText('alice')).toBeInTheDocument()
    expect(screen.getByText('bob')).toBeInTheDocument()
  })

  it('shows create button when users exist and no form is open', () => {
    mockUseUsers.mockReturnValue({ data: { users: mockUsers, passwordOptional: false }, isLoading: false })

    renderUsersSettings()

    expect(screen.getByRole('button', { name: /createUser/i })).toBeInTheDocument()
  })

  it('shows create form when create button is clicked', async () => {
    const user = userEvent.setup()
    mockUseUsers.mockReturnValue({ data: { users: mockUsers, passwordOptional: false }, isLoading: false })

    renderUsersSettings()

    await user.click(screen.getByRole('button', { name: /createUser/i }))

    expect(screen.getByPlaceholderText('users.username')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('users.password')).toBeInTheDocument()
  })

  it('calls createUser.mutate on form submit', async () => {
    const user = userEvent.setup()
    mockUseUsers.mockReturnValue({ data: { users: mockUsers, passwordOptional: false }, isLoading: false })

    renderUsersSettings()

    await user.click(screen.getByRole('button', { name: /createUser/i }))
    await user.type(screen.getByPlaceholderText('users.username'), 'newuser')
    await user.type(screen.getByPlaceholderText('users.password'), 'pass123')

    // Submit the form - there are now two createUser buttons (the original + form submit)
    const submitButtons = screen.getAllByRole('button', { name: /createUser/i })
    await user.click(submitButtons[submitButtons.length - 1])

    expect(mockCreateMutate).toHaveBeenCalledWith(
      { username: 'newuser', password: 'pass123', role: 'listener' },
      expect.any(Object)
    )
  })

  it('shows edit form when edit button is clicked', async () => {
    const user = userEvent.setup()
    mockUseUsers.mockReturnValue({ data: { users: mockUsers, passwordOptional: false }, isLoading: false })

    renderUsersSettings()

    // Click edit on first user (alice)
    const buttons = screen.getAllByRole('button')
    const editButton = buttons.find(b => b.querySelector('.lucide-pencil'))!
    await user.click(editButton)

    expect(screen.getByDisplayValue('alice')).toBeInTheDocument()
  })

  it('calls confirm dialog on delete', async () => {
    const user = userEvent.setup()
    mockUseUsers.mockReturnValue({ data: { users: mockUsers, passwordOptional: false }, isLoading: false })

    renderUsersSettings()

    // Click delete on first user
    const buttons = screen.getAllByRole('button')
    const deleteButton = buttons.find(b => b.querySelector('.lucide-trash-2'))!
    await user.click(deleteButton)

    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'users.deleteUser',
        action: expect.objectContaining({ variant: 'destructive' })
      })
    )
  })

  it('calls deleteUser.mutate when delete is confirmed', async () => {
    const user = userEvent.setup()
    mockUseUsers.mockReturnValue({ data: { users: mockUsers, passwordOptional: false }, isLoading: false })
    mockConfirm.mockImplementation(({ action }: { action: { onClick: () => void } }) => {
      action.onClick()
    })

    renderUsersSettings()

    const buttons = screen.getAllByRole('button')
    const deleteButton = buttons.find(b => b.querySelector('.lucide-trash-2'))!
    await user.click(deleteButton)

    expect(mockDeleteMutate).toHaveBeenCalledWith(1, expect.any(Object))
  })

  it('shows empty state create form when clicking create in empty state', async () => {
    const user = userEvent.setup()
    mockUseUsers.mockReturnValue({ data: { users: [], passwordOptional: false }, isLoading: false })

    renderUsersSettings()

    await user.click(screen.getByRole('button', { name: /createUser/i }))

    expect(screen.getByPlaceholderText('users.username')).toBeInTheDocument()
  })

  it('unlinks an account from single sign-on after confirming', async () => {
    const user = userEvent.setup()
    mockConfirm.mockReset()
    mockUseUsers.mockReturnValue({ data: { users: mockUsers, passwordOptional: true }, isLoading: false })
    renderUsersSettings()

    const row = (name: string) => screen.getByText(name).closest('tr')!

    // alice is not linked
    await user.click(row('alice').querySelectorAll('button')[0])
    expect(screen.queryByRole('button', { name: /unlinkSso/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /cancel/i }))

    await user.click(row('bob').querySelectorAll('button')[0])
    await user.click(screen.getByRole('button', { name: /unlinkSso/ }))
    expect(mockUpdateMutate).not.toHaveBeenCalled()

    mockConfirm.mock.calls[0][0].action.onClick()
    expect(mockUpdateMutate).toHaveBeenCalledWith({ id: 2, unlinkOidc: true }, expect.anything())
  })
})

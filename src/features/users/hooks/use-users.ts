import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/axios'
import type { UserPublic } from '../domain'

interface UsersResponse {
  success: true
  users: UserPublic[]
  /** Single sign-on is configured, so an account can do without a password */
  passwordOptional: boolean
}

export function useUsers(enabled = true) {
  return useQuery({
    queryKey: ['users'],
    queryFn: async () => {
      const { data } = await api.get<UsersResponse>('/users')
      return data
    },
    enabled
  })
}

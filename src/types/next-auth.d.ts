import { DefaultSession } from 'next-auth'
import { AuthMethod, UserRole } from '@/features/users/domain'

declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      role: UserRole
      authMethod: AuthMethod
    } & DefaultSession['user']
  }

  interface User {
    role?: UserRole
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    role?: UserRole
    userId?: string
    authMethod?: AuthMethod
  }
}

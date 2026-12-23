import type { User } from '@/generated/prisma/client'
import { prisma } from '@/infrastructure/prisma/dbClient'

const SAFE_USER_SELECT = {
  id: true,
  username: true,
  role: true,
  password: true,
  oidcSubject: true,
  createdAt: true,
  updatedAt: true
} as const

type SelectedUser = Pick<User, keyof typeof SAFE_USER_SELECT>

export type SafeUser = Omit<SelectedUser, 'password' | 'oidcSubject'> & { hasPassword: boolean; oidcLinked: boolean }

/** Neither the hash nor the identity leaves the server: the client only learns whether there is one. */
function toSafeUser({ password, oidcSubject, ...user }: SelectedUser): SafeUser {
  return { ...user, hasPassword: password !== null, oidcLinked: oidcSubject !== null }
}

export interface CreateUserInput {
  username: string
  password: string | null
  role: string
}

export interface UpdateUserInput {
  username?: string
  password?: string
  role?: string
  /** Null unlinks the OpenID Connect identity */
  oidcSubject?: null
}

export async function listUsers(): Promise<SafeUser[]> {
  const users = await prisma.user.findMany({
    select: SAFE_USER_SELECT,
    orderBy: { createdAt: 'desc' }
  })

  return users.map(toSafeUser)
}

export async function createUser(data: CreateUserInput): Promise<SafeUser> {
  return toSafeUser(await prisma.user.create({ data, select: SAFE_USER_SELECT }))
}

export async function updateUser(id: number, data: UpdateUserInput): Promise<SafeUser> {
  return toSafeUser(await prisma.user.update({ where: { id }, data, select: SAFE_USER_SELECT }))
}

export function deleteUser(id: number): Promise<void> {
  return prisma.user.delete({ where: { id } }).then(() => undefined)
}

export function findUserByUsername(username: string): Promise<User | null> {
  return prisma.user.findUnique({ where: { username } })
}

export function findUserByOidcSubject(oidcSubject: string): Promise<User | null> {
  return prisma.user.findUnique({ where: { oidcSubject } })
}

export function createOidcUser(username: string, oidcSubject: string): Promise<User> {
  return prisma.user.create({ data: { username, oidcSubject, role: 'listener' } })
}

/**
 * Links an account that is not linked yet. False when somebody else got there first: the condition is part of the
 * update, so two identities signing in at once cannot both take the account.
 */
export async function linkOidcSubject(id: number, oidcSubject: string): Promise<boolean> {
  const { count } = await prisma.user.updateMany({ where: { id, oidcSubject: null }, data: { oidcSubject } })
  return count === 1
}

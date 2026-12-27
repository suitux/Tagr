'use client'

import { Loader2Icon, UnlinkIcon, UserIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { PasswordInput } from '@/components/ui/password-input'
import { cn } from '@/lib/utils'

const ROLES = ['tagger', 'listener'] as const

interface UserFormProps {
  initialValues?: { username: string; role: string; hasPassword?: boolean }
  /** Single sign-on is configured, so a new account can do without a password */
  passwordOptional?: boolean
  /** Only given when the account is linked to a single sign-on identity */
  onUnlinkSso?: () => void
  onSubmit: (data: { username: string; password: string; role: string }) => void
  onCancel: () => void
  isPending: boolean
}

export function UserForm({
  initialValues,
  passwordOptional = false,
  onUnlinkSso,
  onSubmit,
  onCancel,
  isPending
}: UserFormProps) {
  const t = useTranslations('users')
  const tRoles = useTranslations('users.roles')
  const tDesc = useTranslations('users.roleDescriptions')
  const [username, setUsername] = useState(initialValues?.username ?? '')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState(initialValues?.role ?? 'listener')

  const isEditing = !!initialValues

  const getPasswordPlaceholder = () => {
    if (isEditing && initialValues.hasPassword !== false) return t('passwordHint')
    return isEditing || passwordOptional ? t('passwordOptional') : t('password')
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSubmit({ username, password, role })
  }

  return (
    <form onSubmit={handleSubmit} className='flex flex-col gap-3 p-4 border rounded-lg bg-muted/30'>
      <InputGroup>
        <InputGroupAddon align='inline-start'>
          <InputGroupText>
            <UserIcon />
          </InputGroupText>
        </InputGroupAddon>
        <InputGroupInput
          placeholder={t('username')}
          value={username}
          onChange={e => setUsername(e.target.value)}
          required
          autoFocus
        />
      </InputGroup>
      <PasswordInput
        placeholder={getPasswordPlaceholder()}
        value={password}
        onChange={e => setPassword(e.target.value)}
        required={!isEditing && !passwordOptional}
      />
      <div className='flex flex-col gap-2'>
        <Label className='text-xs text-muted-foreground'>{t('role')}</Label>
        <div className='grid grid-cols-1 md:grid-cols-2 gap-2'>
          {ROLES.map(r => (
            <button
              key={r}
              type='button'
              onClick={() => setRole(r)}
              className={cn(
                'flex flex-col items-start gap-1 rounded-md border p-3 text-left transition-colors',
                role === r ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/50'
              )}>
              <span className='text-sm font-medium'>{tRoles(r)}</span>
              <span className='text-xs text-muted-foreground leading-snug'>{tDesc(r)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className='flex gap-2 justify-end'>
        {onUnlinkSso && (
          <Button
            type='button'
            variant='outline'
            size='sm'
            className='mr-auto'
            onClick={onUnlinkSso}
            disabled={isPending}>
            <UnlinkIcon className='h-4 w-4' />
            {t('unlinkSso')}
          </Button>
        )}
        <Button type='button' variant='ghost' size='sm' onClick={onCancel}>
          {t('cancel')}
        </Button>
        <Button type='submit' size='sm' disabled={isPending}>
          {isPending && <Loader2Icon className='h-4 w-4 animate-spin' />}
          {isEditing ? t('save') : t('createUser')}
        </Button>
      </div>
    </form>
  )
}

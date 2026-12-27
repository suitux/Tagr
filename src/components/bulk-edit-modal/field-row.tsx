'use client'

import { useTranslations } from 'next-intl'
import { Undo2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { type BulkFieldDescriptor } from '@/features/songs/song-fields'
import { cn } from '@/lib/utils'
import { type AggregateValue, MIXED } from './aggregate-helpers'

interface FieldRowProps {
  field: BulkFieldDescriptor
  aggregate: AggregateValue
  value: string
  isTouched: boolean
  placeholderText: string
  label: string
  onChange: (value: string) => void
  onUndo: () => void
  onBlur: () => void
}

export function FieldRow({
  field,
  aggregate,
  value,
  isTouched,
  placeholderText,
  label,
  onChange,
  onUndo,
  onBlur
}: FieldRowProps) {
  const t = useTranslations('bulkEdit')
  const undoLabel = t('edit.undoField', { field: label })
  const isMixed = aggregate === MIXED
  const placeholder = isMixed ? placeholderText : ''

  const header = (
    <div className='flex h-6 items-center justify-between gap-1'>
      <Label className={cn('text-xs', isTouched && 'text-primary')}>{label}</Label>
      {isTouched && (
        <Button type='button' variant='ghost' size='icon-xs' aria-label={undoLabel} title={undoLabel} onClick={onUndo}>
          <Undo2Icon />
        </Button>
      )}
    </div>
  )

  if (field.type === 'boolean') {
    const selectValue = isTouched ? value || '__noop__' : '__noop__'
    return (
      <div className='space-y-1'>
        {header}
        <Select
          value={selectValue}
          onValueChange={v => {
            if (v === '__noop__') return
            onChange(v)
          }}>
          <SelectTrigger className='w-full' onBlur={onBlur}>
            <SelectValue placeholder={isMixed ? placeholderText : ''} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value='__noop__' disabled>
              {isMixed ? placeholderText : aggregate === true ? 'Yes' : aggregate === false ? 'No' : '—'}
            </SelectItem>
            <SelectItem value='true'>Yes</SelectItem>
            <SelectItem value='false'>No</SelectItem>
          </SelectContent>
        </Select>
      </div>
    )
  }

  const inputType =
    field.type === 'date' ? 'date' : field.type === 'number' || field.type === 'rating' ? 'number' : 'text'

  return (
    <div className='space-y-1'>
      {header}
      <Input
        type={inputType}
        value={value}
        placeholder={placeholder}
        onChange={e => onChange(e.target.value)}
        onBlur={onBlur}
        {...(field.type === 'rating' && { min: 0, max: 100 })}
      />
    </div>
  )
}

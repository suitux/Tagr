import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MusicalKeyBadge } from './musical-key-badge'

describe('MusicalKeyBadge', () => {
  it('uses the same outline color for equivalent keys and both notations', () => {
    const { rerender } = render(<MusicalKeyBadge value='F#m' format='standard' />)
    const classes = screen.getByText('F# minor').className
    expect(screen.getByText('F# minor')).toHaveAttribute('data-variant', 'outline')
    expect(screen.getByText('F# minor')).toHaveClass('bg-transparent', 'border-current')
    rerender(<MusicalKeyBadge value='11A' format='camelot' />)
    expect(screen.getByText('11A').className).toBe(classes)
    rerender(<MusicalKeyBadge value='Gb minor' format='standard' />)
    expect(screen.getByText('F# minor').className).toBe(classes)
  })

  it('uses neutral text and matching outlines for all tagged keys', () => {
    const { rerender } = render(<MusicalKeyBadge value={null} format='camelot' />)
    const colors = new Set<string>()
    for (let number = 1; number <= 12; number++) {
      for (const mode of ['A', 'B']) {
        const key = `${number}${mode}`
        rerender(<MusicalKeyBadge value={key} format='camelot' />)
        colors.add(screen.getByText(key).className)
      }
    }
    expect(colors.size).toBe(1)
    expect(screen.getByText('12B')).toHaveClass('text-muted-foreground', 'border-current', 'bg-transparent')
  })

  it('only highlights estimated keys in orange', () => {
    const { rerender } = render(<MusicalKeyBadge value='C major' format='standard' estimated />)
    expect(screen.getByText('C major')).toHaveClass('text-orange-700', 'dark:text-orange-300', 'border-current', 'bg-transparent')
    rerender(<MusicalKeyBadge value='8B' format='camelot' />)
    expect(screen.getByText('8B')).not.toHaveClass('text-orange-700')
  })

  it('keeps unknown keys neutral and renders nothing for missing keys', () => {
    const { rerender, container } = render(<MusicalKeyBadge value='unknown' format='camelot' />)
    expect(screen.getByText('unknown')).toHaveClass('text-muted-foreground')
    rerender(<MusicalKeyBadge value={null} format='standard' />)
    expect(container).toBeEmptyDOMElement()
  })
})

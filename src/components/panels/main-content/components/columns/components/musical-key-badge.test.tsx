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

  it('assigns a distinct color to each of the 24 keys', () => {
    const { rerender } = render(<MusicalKeyBadge value={null} format='camelot' />)
    const colors = new Set<string>()
    for (let number = 1; number <= 12; number++) {
      for (const mode of ['A', 'B']) {
        const key = `${number}${mode}`
        rerender(<MusicalKeyBadge value={key} format='camelot' />)
        colors.add(screen.getByText(key).className)
      }
    }
    expect(colors.size).toBe(24)
  })

  it('keeps unknown keys neutral and renders nothing for missing keys', () => {
    const { rerender, container } = render(<MusicalKeyBadge value='unknown' format='camelot' />)
    expect(screen.getByText('unknown')).toHaveClass('text-muted-foreground')
    rerender(<MusicalKeyBadge value={null} format='standard' />)
    expect(container).toBeEmptyDOMElement()
  })
})

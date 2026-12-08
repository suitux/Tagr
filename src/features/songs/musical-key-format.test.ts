import { describe, expect, it } from 'vitest'
import { formatMusicalKey, toMusicalKeyFormat } from './musical-key-format'

describe('musical key display', () => {
  const keys = [
    ['G# minor', 'B major'],
    ['D# minor', 'F# major'],
    ['Bb minor', 'C# major'],
    ['F minor', 'Ab major'],
    ['C minor', 'Eb major'],
    ['G minor', 'Bb major'],
    ['D minor', 'F major'],
    ['A minor', 'C major'],
    ['E minor', 'G major'],
    ['B minor', 'D major'],
    ['F# minor', 'A major'],
    ['C# minor', 'E major']
  ]

  it('converts every major and minor key in both directions', () => {
    keys.forEach(([minor, major], index) => {
      expect(formatMusicalKey(minor, 'camelot')).toBe(`${index + 1}A`)
      expect(formatMusicalKey(major, 'camelot')).toBe(`${index + 1}B`)
      expect(formatMusicalKey(`${index + 1}A`, 'standard')).toBe(minor)
      expect(formatMusicalKey(`${index + 1}B`, 'standard')).toBe(major)
    })
  })

  it.each([
    ['F#m', '11A'],
    ['A♭m', '1A'],
    ['Db major', '3B'],
    ['C', '8B'],
    ['am', '8A'],
    ['C-Major', 'C-Major'],
    ['13A', '13A'],
    ['8a', '8A'],
    ['A Dorian', 'A Dorian'],
    ['B♭ moll', '3A'],
    ['C dur', '8B']
  ])('formats %s as %s in Camelot notation', (input, expected) => {
    expect(formatMusicalKey(input, 'camelot')).toBe(expected)
  })

  it('leaves unrecognized values intact and handles absent keys', () => {
    expect(formatMusicalKey('  unknown  ', 'standard')).toBe('  unknown  ')
    expect(formatMusicalKey(null, 'camelot')).toBeNull()
    expect(toMusicalKeyFormat('camelot')).toBe('camelot')
    expect(toMusicalKeyFormat('invalid')).toBe('standard')
  })
})

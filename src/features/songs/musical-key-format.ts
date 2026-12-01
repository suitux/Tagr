export type MusicalKeyFormat = 'standard' | 'camelot'

// Each position is a Camelot number, beginning with 1.
const MINOR_KEYS = ['G#', 'D#', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#']
const MAJOR_KEYS = ['B', 'F#', 'C#', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E']
const PITCH_CLASSES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

export function toMusicalKeyFormat(value: unknown): MusicalKeyFormat {
  return value === 'camelot' ? 'camelot' : 'standard'
}

function pitchClass(note: string): number | undefined {
  const match = /^([A-G])([#b]?)$/i.exec(note)
  if (!match) return undefined
  const pitch = PITCH_CLASSES[match[1].toUpperCase()]
  return (pitch + (match[2] === '#' ? 1 : match[2].toLowerCase() === 'b' ? -1 : 0) + 12) % 12
}

export function formatMusicalKey(value: string | null | undefined, format: MusicalKeyFormat): string | null {
  if (!value) return null
  const normalized = value.trim().replace(/♯/g, '#').replace(/♭/g, 'b')
  const camelot = /^(1[0-2]|[1-9])\s*([ab])$/i.exec(normalized)
  let number: number
  let minor: boolean

  if (camelot) {
    number = Number(camelot[1])
    minor = camelot[2].toUpperCase() === 'A'
  } else {
    const note = /^([A-G](?:#|b)?)(?:\s*(major|minor|maj|min|m|dur|moll))?$/i.exec(normalized)
    if (!note) return value
    const scale = note[2] ?? ''
    minor = scale === 'm' || /^(minor|min|moll)$/i.test(scale)
    const pitch = pitchClass(note[1])
    const keys = minor ? MINOR_KEYS : MAJOR_KEYS
    number = keys.findIndex(key => pitchClass(key) === pitch) + 1
    if (!number) return value
  }

  if (format === 'camelot') return `${number}${minor ? 'A' : 'B'}`
  return `${(minor ? MINOR_KEYS : MAJOR_KEYS)[number - 1]} ${minor ? 'minor' : 'major'}`
}

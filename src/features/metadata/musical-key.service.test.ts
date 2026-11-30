import { execFileSync, spawnSync } from 'child_process'
import { mkdtemp, rm } from 'fs/promises'
import os from 'os'
import path from 'path'
import { readAudioMetadata } from 'audiotagr'
import { describe, expect, it } from 'vitest'
import { analyzeMusicalKey, estimateMusicalKey, readTaggedKey } from './musical-key.service'

describe('musical key tags', () => {
  it.each([
    ['ID3v2.4:TKEY', 'F#m'],
    ['ID3v2.4:TXXX:INITIALKEY', '8A'],
    ['vorbis:KEY', 'C major'],
    ['asf:WM/InitialKey', 'Bb minor'],
    ['iTunes:----:com.apple.iTunes:initialkey', 'Am']
  ])('reads %s without changing its notation', (key, value) => {
    expect(readTaggedKey([{ key, value }])).toBe(value)
  })

  it('ignores unrelated and empty tags', () => {
    expect(readTaggedKey([{ key: 'vorbis:KEYWORDS', value: 'C' }, { key: 'vorbis:KEY', value: ' ' }])).toBeNull()
  })
})

describe('key analysis', () => {
  it('recognizes major and minor synthetic chords using the real extractor', async () => {
    const chord = (frequencies: number[]) => Float32Array.from({ length: 11025 * 6 }, (_, i) =>
      frequencies.reduce((sum, frequency) => sum + Math.sin(2 * Math.PI * frequency * i / 11025), 0) / 3)
    expect(await estimateMusicalKey(chord([261.63, 329.63, 392]))).toBe('C major')
    expect(await estimateMusicalKey(chord([220, 261.63, 329.63]))).toBe('A minor')
  }, 30000)

  it('does not assign a key to silence or very short audio', async () => {
    expect(await estimateMusicalKey(new Float32Array(11025 * 3))).toBeNull()
    expect(await estimateMusicalKey(new Float32Array(100))).toBeNull()
  })

  it.skipIf(spawnSync('ffmpeg', ['-version']).status !== 0)('decodes an actual audio file with ffmpeg', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'tagr-key-test-'))
    try {
      const file = path.join(dir, 'chord.wav')
      execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
        'aevalsrc=0.2*sin(2*PI*261.63*t)+0.2*sin(2*PI*329.63*t)+0.2*sin(2*PI*392*t):s=44100:d=6',
        '-y', file])
      expect(await analyzeMusicalKey(file)).toBe('C major')
      await expect(analyzeMusicalKey(path.join(dir, 'missing.wav'))).rejects.toThrow('ffmpeg failed')
      const tagged = path.join(dir, 'tagged.mp3')
      execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-metadata', 'initialkey=F#m', '-y', tagged])
      expect(readTaggedKey((await readAudioMetadata(tagged)).customTags)).toBe('F#m')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }, 30000)
})

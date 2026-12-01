import { execFileSync, spawnSync } from 'child_process'
import { mkdtemp, rm } from 'fs/promises'
import os from 'os'
import path from 'path'
import { readAudioMetadata } from 'audiotagr'
import { describe, expect, it } from 'vitest'
import { analyzeBpm, analyzeMusicalKey, estimateBpm, estimateMusicalKey, readTaggedKey } from './musical-key.service'
import { writeMetadataToFile } from './metadata-write.service'
import { fitBpmToRange, isBpmRange } from './bpm-range'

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
  it('uses the selected range to resolve real half-tempo estimates', async () => {
    const bpm = 174
    const samples = Float32Array.from({ length: 44100 * 20 }, (_, i) => {
      const t = (i / 44100) % (60 / bpm)
      return Math.exp(-t * 60) * Math.sin(2 * Math.PI * 180 * t)
    })
    expect(await estimateBpm(samples, { min: 120, max: 200 })).toBe(174)
  }, 30000)

  it('only uses valid half/double-tempo candidates within the range', () => {
    expect(fitBpmToRange(87, { min: 120, max: 200 })).toBe(174)
    expect(fitBpmToRange(174, { min: 70, max: 100 })).toBe(87)
    expect(fitBpmToRange(87, { min: 130, max: 150 })).toBeNull()
    expect(isBpmRange({ min: 200, max: 120 })).toBe(false)
    expect(isBpmRange({ min: 40, max: 301 })).toBe(false)
    expect(isBpmRange({ min: 120.5, max: 200 })).toBe(false)
  })
  it.each([90, 120])('measures a synthetic %i BPM beat using the real extractor', async bpm => {
    const samples = Float32Array.from({ length: 44100 * 20 }, (_, i) => {
      const t = (i / 44100) % (60 / bpm)
      return Math.exp(-t * 60) * Math.sin(2 * Math.PI * 180 * t)
    })
    expect(await estimateBpm(samples)).toBeCloseTo(bpm, 0)
  }, 30000)

  it('does not assign BPM to silence or very short audio', async () => {
    expect(await estimateBpm(new Float32Array(44100 * 12))).toBeNull()
    expect(await estimateBpm(new Float32Array(100))).toBeNull()
  })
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
      const beat = path.join(dir, 'beat.wav')
      execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
        'aevalsrc=exp(-60*mod(t\\,0.5))*sin(2*PI*180*mod(t\\,0.5)):s=44100:d=20',
        '-y', beat])
      expect(await analyzeBpm(beat)).toBe(120)
      for (const extension of ['mp3', 'flac', 'm4a', 'aiff', 'ogg', 'wav']) {
        const output = path.join(dir, `roundtrip.${extension}`)
        execFileSync('ffmpeg', ['-v', 'error', '-i', beat, '-y', output])
        await writeMetadataToFile(output, { bpm: 120, customMetadata: [{ key: 'INITIALKEY', value: 'C major' }] })
        const reread = await readAudioMetadata(output)
        expect(reread.bpm, extension).toBe(120)
        expect(readTaggedKey(reread.customTags), extension).toBe('C major')
      }
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }, 30000)
})

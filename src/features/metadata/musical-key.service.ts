import type { TagKeyValue } from 'audiotagr/tags'
import { spawn } from 'child_process'
import { createRequire } from 'module'
import path from 'path'
import { Worker } from 'worker_threads'
import { DEFAULT_BPM_RANGE, fitBpmToRange, isBpmRange, type BpmRange } from './bpm-range'

const SAMPLE_RATE = 11025
const MAX_SECONDS = 90
const KEY_NAMES = new Set(['TKEY', 'TKE', 'INITIALKEY', 'INITIAL KEY', 'KEY', 'WM/INITIALKEY'])

export function readTaggedKey(tags: TagKeyValue[]): string | null {
  for (const tag of tags) {
    const name = tag.key.split(':').pop()?.trim().toUpperCase()
    const value = tag.value?.trim()
    if (name && KEY_NAMES.has(name) && value) return value
  }
  return null
}

function decodeAudio(filePath: string, sampleRate = SAMPLE_RATE): Promise<Float32Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'ffmpeg',
      [
        '-v',
        'error',
        '-nostdin',
        '-i',
        filePath,
        '-t',
        String(MAX_SECONDS),
        '-vn',
        '-ac',
        '1',
        '-ar',
        String(sampleRate),
        '-f',
        'f32le',
        'pipe:1'
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    )
    const chunks: Buffer[] = []
    let size = 0
    let stderr = ''
    let failure: Error | undefined
    const timeout = setTimeout(() => {
      failure = new Error('Audio decoder timed out')
      child.kill()
    }, 120_000)
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > sampleRate * MAX_SECONDS * 4 + 4096) {
        failure = new Error('Audio decoder exceeded the analysis size limit')
        child.kill()
      } else {
        chunks.push(chunk)
      }
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-4096)
    })
    child.on('error', reject)
    child.on('close', code => {
      clearTimeout(timeout)
      if (failure) return reject(failure)
      if (code !== 0) return reject(new Error(`ffmpeg failed (${code}): ${stderr.trim()}`))
      const buffer = Buffer.concat(chunks)
      const samples = new Float32Array(Math.floor(buffer.length / 4))
      for (let i = 0; i < samples.length; i++) samples[i] = buffer.readFloatLE(i * 4)
      resolve(samples)
    })
  })
}

// Keep the CPU-intensive WASM analysis off the Next.js event loop.
const WORKER_SOURCE = `
  const { parentPort, workerData } = require('worker_threads')
  try {
    const Essentia = require(workerData.core)
    const wasm = require(workerData.wasm)
    const essentia = new Essentia(wasm)
    const audio = essentia.arrayToVector(new Float32Array(workerData.samples))
    try {
      const result = workerData.kind === 'bpm'
        ? essentia.PercivalBpmEstimator(audio, 1024, 2048, 128, 128, workerData.range.max, workerData.range.min, workerData.sampleRate)
        : essentia.KeyExtractor(audio, true, 4096, 4096, 12, 3500, 60, 25, 0.2, 'bgate', workerData.sampleRate)
      parentPort.postMessage(result)
    } finally {
      audio.delete()
      essentia.delete()
    }
  } catch (error) {
    parentPort.postMessage({ error: error instanceof Error ? error.message : String(error) })
  }
`

interface AnalysisResult {
  key?: string
  scale?: string
  strength?: number
  bpm?: number
  error?: string
}

async function estimate(
  samples: Float32Array<ArrayBuffer>,
  kind: 'key' | 'bpm',
  sampleRate: number,
  range: BpmRange = DEFAULT_BPM_RANGE
): Promise<AnalysisResult | null> {
  let energy = 0
  for (const sample of samples) energy += sample * sample
  if (samples.length < sampleRate * (kind === 'bpm' ? 10 : 2) || energy / samples.length < 1e-8) return null

  const nodeRequire = createRequire(path.join(process.cwd(), 'package.json'))
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_SOURCE, {
      eval: true,
      workerData: {
        core: nodeRequire.resolve('essentia.js/dist/essentia.js-core.umd.js'),
        wasm: nodeRequire.resolve('essentia.js/dist/essentia-wasm.umd.js'),
        samples: samples.buffer,
        sampleRate,
        kind,
        range
      },
      transferList: [samples.buffer]
    })
    let settled = false
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true
        worker.terminate()
        reject(new Error('Audio analysis worker timed out'))
      }
    }, 120_000)
    worker.once('message', (result: AnalysisResult) => {
      clearTimeout(timeout)
      settled = true
      if (result.error) return reject(new Error(result.error))
      resolve(result)
    })
    worker.once('error', error => {
      clearTimeout(timeout)
      reject(error)
    })
    worker.once('exit', code => {
      if (!settled) reject(new Error(`Audio analysis worker exited without a result (${code})`))
    })
  })
}

export async function estimateMusicalKey(samples: Float32Array<ArrayBuffer>): Promise<string | null> {
  const result = await estimate(samples, 'key', SAMPLE_RATE)
  if (!result) return null
  if (!result.key || !['major', 'minor'].includes(result.scale ?? '') || !Number.isFinite(result.strength)) {
    throw new Error('Invalid key analysis result')
  }
  return `${result.key} ${result.scale}`
}

export async function estimateBpm(
  samples: Float32Array<ArrayBuffer>,
  range: BpmRange = DEFAULT_BPM_RANGE
): Promise<number | null> {
  if (!isBpmRange(range)) throw new Error('Invalid BPM range')
  const result = await estimate(samples, 'bpm', 44100, range)
  if (!result) return null
  if (typeof result.bpm !== 'number' || !Number.isFinite(result.bpm) || result.bpm <= 0) {
    throw new Error('Invalid BPM analysis result')
  }
  return fitBpmToRange(result.bpm, range)
}

export async function analyzeBpm(filePath: string, range: BpmRange = DEFAULT_BPM_RANGE): Promise<number | null> {
  return estimateBpm(await decodeAudio(filePath, 44100), range)
}

export async function analyzeMusicalKey(filePath: string): Promise<string | null> {
  return estimateMusicalKey(await decodeAudio(filePath))
}

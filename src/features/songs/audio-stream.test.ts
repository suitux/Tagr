// @vitest-environment node
import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parseByteRange, streamAudioFile } from './audio-stream'

describe('parseByteRange', () => {
  it('is null without a header', () => {
    expect(parseByteRange(null, 100)).toBeNull()
  })

  it('reads a closed range', () => {
    expect(parseByteRange('bytes=10-19', 100)).toEqual({ start: 10, end: 19 })
  })

  it('reads an open range to the end of the file', () => {
    expect(parseByteRange('bytes=10-', 100)).toEqual({ start: 10, end: 99 })
  })

  it('reads a suffix range', () => {
    expect(parseByteRange('bytes=-30', 100)).toEqual({ start: 70, end: 99 })
    expect(parseByteRange('bytes=-500', 100)).toEqual({ start: 0, end: 99 })
  })

  it('clamps an end past the file instead of refusing it', () => {
    expect(parseByteRange('bytes=90-500', 100)).toEqual({ start: 90, end: 99 })
  })

  it.each(['bytes=100-', 'bytes=200-300', 'bytes=20-10', 'bytes=-0', 'bytes=-', 'items=0-5', 'bytes=a-b'])(
    'refuses %s',
    header => {
      expect(parseByteRange(header, 100)).toBe('unsatisfiable')
    }
  )
})

describe('streamAudioFile', () => {
  let dir: string
  let filePath: string
  const content = Buffer.from(Array.from({ length: 1000 }, (_, index) => index % 256))

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tagr-audio-stream-'))
    filePath = path.join(dir, 'song.flac')
    fs.writeFileSync(filePath, content)
  })

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('sends the whole file without a range', async () => {
    const response = await streamAudioFile(filePath, null)

    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Length')).toBe('1000')
    expect(response.headers.get('Content-Type')).toBe('audio/flac')
    expect(response.headers.get('Accept-Ranges')).toBe('bytes')
    expect(Buffer.from(await response.arrayBuffer()).equals(content)).toBe(true)
  })

  it('sends only the bytes of a range', async () => {
    const response = await streamAudioFile(filePath, 'bytes=100-199')

    expect(response.status).toBe(206)
    expect(response.headers.get('Content-Range')).toBe('bytes 100-199/1000')
    expect(response.headers.get('Content-Length')).toBe('100')
    expect(Buffer.from(await response.arrayBuffer()).equals(content.subarray(100, 200))).toBe(true)
  })

  it('answers 416 to a range past the end', async () => {
    const response = await streamAudioFile(filePath, 'bytes=1000-')

    expect(response.status).toBe(416)
    expect(response.headers.get('Content-Range')).toBe('bytes */1000')
  })

  it('answers 404 when the file is gone', async () => {
    const response = await streamAudioFile(path.join(dir, 'missing.flac'), null)
    expect(response.status).toBe(404)
  })

  it('sends the whole file even when it is deleted right after answering', async () => {
    const evicted = path.join(dir, 'evicted.opus')
    fs.writeFileSync(evicted, content)

    const response = await streamAudioFile(evicted, null)
    fs.rmSync(evicted)

    expect(Buffer.from(await response.arrayBuffer()).equals(content)).toBe(true)
  })

  it('reports the bytes it sent and keeps the caller headers', async () => {
    let sent = 0
    const response = await streamAudioFile(filePath, 'bytes=0-499', {
      contentType: 'audio/ogg',
      headers: { 'Server-Timing': 'db;dur=1.0' },
      onBytes: bytes => {
        sent += bytes
      }
    })

    expect(response.headers.get('Content-Type')).toBe('audio/ogg')
    expect(response.headers.get('Server-Timing')).toBe('db;dur=1.0')
    expect((await response.arrayBuffer()).byteLength).toBe(500)
    expect(sent).toBe(500)
  })
})

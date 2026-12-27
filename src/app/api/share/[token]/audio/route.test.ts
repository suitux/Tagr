// @vitest-environment node
import { NextResponse } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { findSharedLinkWithSongFile } from '@/features/share/share.repository'
import { streamAudioFile } from '@/features/songs/audio-stream'
import { GET } from './route'

vi.mock('@/features/share/share.repository', () => ({ findSharedLinkWithSongFile: vi.fn() }))
vi.mock('@/features/songs/audio-stream', () => ({ streamAudioFile: vi.fn() }))

const plainName = '01 Intro.mp3'
const encodedNames = ['Песня "uno".mp3', 'Песня про дождь.mp3', '夜に駆ける.mp3']

beforeEach(() => {
  vi.mocked(streamAudioFile).mockImplementation(
    async () => new NextResponse('fake', { status: 206, headers: { 'Content-Range': 'bytes 0-3/4' } })
  )
})

const dispositionPattern = /^inline; filename="([^"\\]*)"(?:; filename\*=UTF-8''(\S+))?$/

async function getDisposition(fileName: string) {
  vi.mocked(findSharedLinkWithSongFile).mockResolvedValue({
    expiresAt: new Date(Date.now() + 60_000),
    song: { filePath: `/fake/${fileName}`, fileName }
  } as unknown as Awaited<ReturnType<typeof findSharedLinkWithSongFile>>)

  const response = await GET(new Request('http://localhost/api/share/t/audio', { headers: { range: 'bytes=0-3' } }), {
    params: Promise.resolve({ token: 't' })
  })

  expect(streamAudioFile).toHaveBeenCalledWith(`/fake/${fileName}`, 'bytes=0-3')
  expect(response.status).toBe(206)
  expect(response.headers.get('Content-Range')).toBe('bytes 0-3/4')

  const match = dispositionPattern.exec(response.headers.get('Content-Disposition') ?? '')
  expect(match).not.toBeNull()
  return { asciiName: match![1], encodedName: match![2] }
}

describe('GET /api/share/[token]/audio', () => {
  it('serves a plain Latin name inline without requiring filename*', async () => {
    const { asciiName, encodedName } = await getDisposition(plainName)

    expect(asciiName).toBe(plainName)
    if (encodedName !== undefined) expect(decodeURIComponent(encodedName)).toBe(plainName)
  })

  it.each(encodedNames)('keeps the real name in filename* and a safe ASCII stand-in for %s', async fileName => {
    const { asciiName, encodedName } = await getDisposition(fileName)

    expect(encodedName).toBeDefined()
    expect(decodeURIComponent(encodedName!)).toBe(fileName)
    expect(asciiName).toMatch(/^[\x20-\x7e]+$/)
    expect(asciiName).not.toMatch(/["\\]/)
  })
})

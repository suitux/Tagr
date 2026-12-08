import { describe, expect, it } from 'vitest'
import { attachmentDisposition } from './content-disposition'

describe('attachmentDisposition', () => {
  it('keeps a plain name as it is', () => {
    expect(attachmentDisposition('01 Intro.mp3')).toBe(
      `attachment; filename="01 Intro.mp3"; filename*=UTF-8''01%20Intro.mp3`
    )
  })

  it('sends non-ASCII names percent-encoded, with an ASCII stand-in', () => {
    const header = attachmentDisposition('Песня “uno”.flac')

    expect(header).toContain('filename="_____ _uno_.flac"')
    expect(header).toContain(`filename*=UTF-8''${encodeURIComponent('Песня “uno”.flac')}`)
    // What a `Headers` object refuses: anything outside Latin-1
    expect(() => new Headers({ 'Content-Disposition': header })).not.toThrow()
  })

  it('cannot be broken out of with quotes or backslashes', () => {
    const header = attachmentDisposition(`a"b\\c'(d)*.mp3`)

    expect(header).toContain('filename="a_b_c\'(d)*.mp3"')
    expect(header).toContain(`filename*=UTF-8''a%22b%5Cc%27%28d%29%2A.mp3`)
  })
})

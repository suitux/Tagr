/** `Content-Disposition` for a file the browser should save under `fileName`. */
export function attachmentDisposition(fileName: string): string {
  return disposition('attachment', fileName)
}

/** `Content-Disposition` for a file the browser may play or show itself, saved as `fileName` on request. */
export function inlineDisposition(fileName: string): string {
  return disposition('inline', fileName)
}

/**
 * A header value only takes Latin-1, so the real name travels percent-encoded in `filename*`
 * (RFC 6266 / RFC 5987) and `filename` carries an ASCII stand-in for clients that ignore it.
 */
function disposition(type: 'attachment' | 'inline', fileName: string): string {
  const asciiName = fileName.replace(/[^\x20-\x7e]|["\\]/g, '_')
  const encodedName = encodeURIComponent(fileName).replace(
    /['()*]/g,
    char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  )

  return `${type}; filename="${asciiName}"; filename*=UTF-8''${encodedName}`
}

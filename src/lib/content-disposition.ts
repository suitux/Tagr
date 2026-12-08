/**
 * `Content-Disposition` for a file the browser should save under `fileName`.
 *
 * A header value only takes Latin-1, so the real name travels percent-encoded in `filename*`
 * (RFC 6266 / RFC 5987) and `filename` carries an ASCII stand-in for clients that ignore it.
 */
export function attachmentDisposition(fileName: string): string {
  const asciiName = fileName.replace(/[^\x20-\x7e]|["\\]/g, '_')
  const encodedName = encodeURIComponent(fileName).replace(
    /['()*]/g,
    char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  )

  return `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`
}

import type { AudioFormat, PlaybackSessionStats } from './domain'

interface PlaybackSession extends PlaybackSessionStats {
  songId: number
}

/** Enough for every song a busy instance has playing or buffered at once; the oldest make room. */
const MAX_SESSIONS = 500

const globalForSessions = globalThis as unknown as { __playbackSessions?: Map<string, PlaybackSession> }

function getSessions(): Map<string, PlaybackSession> {
  return (globalForSessions.__playbackSessions ??= new Map())
}

/** A play id is made up by the browser (`crypto.randomUUID()`), so it is only ever trusted as a map key. */
export function isPlayId(value: string | null): value is string {
  return value !== null && /^[A-Za-z0-9-]{8,64}$/.test(value)
}

function sessionKey(playId: string, songId: number): string {
  return `${songId}:${playId}`
}

/** What an earlier request of this same play was served, so every range of one play gets the same bytes. */
export function getPlaybackSessionFormat(playId: string, songId: number): AudioFormat | null {
  return getSessions().get(sessionKey(playId, songId))?.format ?? null
}

/**
 * Counts one more request of a play and hands back the callback that adds up the bytes it sends.
 * The browser asks for a song in several ranges; the play id in the URL is what ties them together.
 */
export function trackPlaybackRequest(playId: string, songId: number, format: AudioFormat): (bytes: number) => void {
  const sessions = getSessions()
  const key = sessionKey(playId, songId)
  let session = sessions.get(key)

  if (!session) {
    session = { songId, format, requests: 0, bytes: 0 }
    sessions.set(key, session)

    if (sessions.size > MAX_SESSIONS) {
      const oldest = sessions.keys().next().value
      if (oldest !== undefined) sessions.delete(oldest)
    }
  }

  session.requests++
  const tracked = session

  return bytes => {
    tracked.bytes += bytes
  }
}

export function getPlaybackSessionStats(playId: string, songId: number): PlaybackSessionStats | null {
  const session = getSessions().get(sessionKey(playId, songId))
  return session ? { format: session.format, requests: session.requests, bytes: session.bytes } : null
}

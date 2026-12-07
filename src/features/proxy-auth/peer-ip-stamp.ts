import { randomBytes } from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import type { IncomingMessage } from 'node:http'

/**
 * Next.js never hands the socket address to route handlers or to `proxy.ts`: all it does is
 * `x-forwarded-for ??= socket.remoteAddress`, which a client reaching Tagr directly can pre-fill with whatever it
 * likes. The trusted-header login needs the *real* peer (the reverse proxy), so every incoming request is stamped
 * here, before Next sees it, with `<nonce>:<remoteAddress>`.
 *
 * The nonce is random per process and never leaves it. A reader only believes a stamp carrying it, so if this patch
 * is ever not installed a client-supplied header is worthless and the feature fails closed.
 */
export const PEER_HEADER = 'x-tagr-peer'

const NONCE_KEY = Symbol.for('tagr.peerNonce')
const INSTALLED_KEY = Symbol.for('tagr.peerStampInstalled')

const STAMPED_EVENTS = new Set(['request', 'upgrade', 'checkContinue', 'checkExpectation'])

type PeerGlobals = typeof globalThis & {
  [NONCE_KEY]?: string
  [INSTALLED_KEY]?: boolean
}

const peerGlobals = globalThis as PeerGlobals

export function getPeerNonce(): string | undefined {
  return peerGlobals[NONCE_KEY]
}

function stamp(req: IncomingMessage, nonce: string) {
  const address = req.socket?.remoteAddress
  if (address) {
    req.headers[PEER_HEADER] = `${nonce}:${address}`
  } else {
    delete req.headers[PEER_HEADER]
  }
}

function patchEmit(prototype: { emit: (event: string | symbol, ...args: unknown[]) => boolean }, nonce: string) {
  const originalEmit = prototype.emit

  prototype.emit = function patchedEmit(this: unknown, event: string | symbol, ...args: unknown[]) {
    if (typeof event === 'string' && STAMPED_EVENTS.has(event)) {
      const req = args[0] as IncomingMessage | undefined
      if (req?.headers) stamp(req, nonce)
    }
    return originalEmit.call(this, event, ...args)
  }
}

export function installPeerIpStamp(): void {
  if (peerGlobals[INSTALLED_KEY]) return

  const nonce = randomBytes(32).toString('hex')
  peerGlobals[NONCE_KEY] = nonce
  peerGlobals[INSTALLED_KEY] = true

  // https.Server does not inherit from http.Server, so both prototypes are patched
  patchEmit(http.Server.prototype as never, nonce)
  patchEmit(https.Server.prototype as never, nonce)
}

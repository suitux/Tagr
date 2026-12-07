// @vitest-environment node
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getPeerNonce, installPeerIpStamp, PEER_HEADER } from './peer-ip-stamp'

describe('installPeerIpStamp', () => {
  let server: http.Server
  let port: number

  beforeAll(async () => {
    installPeerIpStamp()
    server = http.createServer((req, res) => res.end(String(req.headers[PEER_HEADER])))
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    port = (server.address() as AddressInfo).port
  })

  afterAll(() => new Promise<void>(resolve => server.close(() => resolve())))

  const request = (headers: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:${port}/`, { headers }).then(response => response.text())

  it('stamps the socket address together with the process nonce', async () => {
    expect(getPeerNonce()).toMatch(/^[0-9a-f]{64}$/)
    expect(await request()).toBe(`${getPeerNonce()}:127.0.0.1`)
  })

  it('overwrites a stamp sent by the client', async () => {
    expect(await request({ [PEER_HEADER]: 'forged:10.9.9.9' })).toBe(`${getPeerNonce()}:127.0.0.1`)
  })

  it('keeps the same nonce when installed twice', () => {
    const nonce = getPeerNonce()
    installPeerIpStamp()
    expect(getPeerNonce()).toBe(nonce)
  })
})

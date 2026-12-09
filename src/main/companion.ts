import crypto from 'node:crypto'
import http from 'node:http'
import os from 'node:os'
import { logger } from './log'
import type { CompanionState } from '../shared/types'

const log = logger('companion')

/**
 * Phone companion: a small read-only page on the home network that shows the stream's stats, the
 * game and its next achievements on a phone. Off unless the user turns it on.
 *
 * - Listens only on this PC's private (home network) IPv4 address, never on public addresses.
 * - Every request needs the random key from the QR code (new each time the app starts, compared in
 *   constant time); anything else gets 404.
 * - GET only, no cookies, no CORS, a strict Content-Security-Policy, no third-party content.
 * - Serves only what the app chose to share: game, stats and achievements. No tokens, no IDs.
 */

export interface CompanionAchievements {
  earned: number
  total: number
  next: { name: string; description: string; rarity?: number; gamerscore: number }[]
}

export interface CompanionInfo {
  url: string
  address: string
  port: number
}

/** A private IPv4 address of this PC (10/8, 172.16/12, 192.168/16), Ethernet/Wi-Fi first. Exported for tests. */
export function lanAddress(ifaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces()): string | null {
  const isPrivate = (a: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a)
  const list = Object.entries(ifaces).flatMap(([name, xs]) => (xs ?? []).filter((x) => x.family === 'IPv4' && !x.internal && isPrivate(x.address)).map((x) => ({ name, address: x.address })))
  const virtual = /vethernet|virtualbox|vmware|hyper-v|wsl|docker|loopback|bluetooth/i
  return (list.find((x) => !virtual.test(x.name)) ?? list[0])?.address ?? null
}

/** Constant-time key check. Exported for tests. */
export function keyMatches(given: string | null, key: string): boolean {
  if (!given) return false
  const a = Buffer.from(given)
  const b = Buffer.from(key)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

export class Companion {
  private server: http.Server | null = null
  private key = crypto.randomBytes(18).toString('base64url')
  private state: CompanionState = { streaming: false }
  private info: CompanionInfo | null = null

  constructor(
    private achievements: (titleId: string) => Promise<CompanionAchievements | null>,
    private page: () => string
  ) {}

  setState(s: CompanionState): void {
    this.state = s
  }

  current(): CompanionInfo | null {
    return this.info
  }

  /** `at` is for tests (a loopback address); the app always uses the home-network address. */
  async start(preferredPort = 47_820, at?: string): Promise<CompanionInfo> {
    if (this.info) return this.info
    const address = at ?? lanAddress()
    if (!address) throw new Error('This PC is not on a home network (no private network address found).')
    const server = http.createServer((req, res) => void this.handle(req, res))
    server.headersTimeout = 5000
    server.requestTimeout = 10_000
    const port = await new Promise<number>((resolve, reject) => {
      const tryListen = (p: number) => {
        // In use, or reserved by Windows (Hyper-V/WSL reserve port ranges, reported as EACCES): any free port will do.
        server.once('error', (e: NodeJS.ErrnoException) => (p !== 0 && (e.code === 'EADDRINUSE' || e.code === 'EACCES') ? tryListen(0) : reject(e)))
        server.listen(p, address, () => resolve((server.address() as { port: number }).port))
      }
      tryListen(preferredPort)
    })
    this.server = server
    this.info = { address, port, url: `http://${address}:${port}/?k=${this.key}` }
    log.info(`Phone companion on port ${port}`)
    return this.info
  }

  async stop(): Promise<void> {
    const s = this.server
    this.server = null
    this.info = null
    if (s) await new Promise<void>((r) => s.close(() => r()))
    // A new key each time it is turned on, so an old QR code stops working.
    this.key = crypto.randomBytes(18).toString('base64url')
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const base = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' }
    const url = new URL(req.url ?? '/', 'http://companion')
    if (req.method !== 'GET' || !keyMatches(url.searchParams.get('k'), this.key)) {
      res.writeHead(404, { ...base, 'Content-Type': 'text/plain' }).end('Not found')
      return
    }
    try {
      if (url.pathname === '/') {
        res
          .writeHead(200, {
            ...base,
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src https://*.xboxlive.com https://store-images.s-microsoft.com data:; connect-src 'self'; base-uri 'none'; form-action 'none'"
          })
          .end(this.page())
      } else if (url.pathname === '/api/state') {
        const s = this.state
        const ach = s.streaming && s.titleId ? await this.achievements(s.titleId).catch(() => null) : null
        res.writeHead(200, { ...base, 'Content-Type': 'application/json' }).end(JSON.stringify({ ...s, achievements: ach, now: Date.now() }))
      } else res.writeHead(404, { ...base, 'Content-Type': 'text/plain' }).end('Not found')
    } catch {
      res.writeHead(500, { ...base, 'Content-Type': 'text/plain' }).end('Error')
    }
  }
}

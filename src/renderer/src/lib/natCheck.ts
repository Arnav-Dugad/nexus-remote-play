/**
 * Away-from-home check: what kind of NAT this network has, found with two public STUN servers.
 *
 * Remote Play connects the PC and the console directly when it can, and through Microsoft's relay
 * when it can't. A direct path needs the network here to keep the same outside port for a socket
 * whatever it talks to ("cone" NAT). A "symmetric" NAT gives a different outside port per
 * destination, which defeats hole punching: the stream then goes through the relay (slower).
 *
 * Only runs when the user clicks the check. The STUN servers see this network's public address
 * (as every web call or game server does); nothing is stored, logged or shown with it.
 */

export type NatKind = 'open' | 'cone' | 'symmetric' | 'udp-blocked'

export interface NatResult {
  kind: NatKind
  /** IPv6 with a global address on this PC (consoles prefer IPv6 for direct connections). */
  ipv6: boolean
  /** STUN servers that answered, out of those asked. */
  answered: number
  asked: number
}

export interface ParsedCandidate {
  type: string
  protocol: string
  address: string
  port: number
  relatedAddress?: string
  relatedPort?: number
  /** Which STUN server produced it (Chromium's `url` on the candidate event). */
  url?: string
}

/** Parses an ICE candidate line ("candidate:… 1 udp 1677729535 203.0.113.5 54321 typ srflx raddr … rport …"). */
export function parseCandidate(line: string, url?: string): ParsedCandidate | null {
  const f = line.replace(/^a=/, '').replace(/^candidate:/, '').trim().split(/\s+/)
  if (f.length < 8 || f[6] !== 'typ') return null
  const c: ParsedCandidate = { protocol: f[2].toLowerCase(), address: f[4], port: Number(f[5]), type: f[7], url }
  const ra = f.indexOf('raddr')
  const rp = f.indexOf('rport')
  if (ra > 0 && f[ra + 1]) c.relatedAddress = f[ra + 1]
  if (rp > 0 && f[rp + 1]) c.relatedPort = Number(f[rp + 1])
  return Number.isFinite(c.port) ? c : null
}

const isGlobalV6 = (a: string) => a.includes(':') && !/^(fe80|fc|fd|::1)/i.test(a)

/**
 * Classifies the NAT from the candidates gathered by one connection asking two STUN servers:
 * the same local socket asks both, so different outside ports for one local port mean symmetric.
 */
export function classifyNat(cands: ParsedCandidate[], asked: number): NatResult {
  const udp = cands.filter((c) => c.protocol === 'udp')
  const host = udp.filter((c) => c.type === 'host')
  const srflx = udp.filter((c) => c.type === 'srflx' && !c.address.includes(':'))
  const ipv6 = host.some((c) => isGlobalV6(c.address))
  const answered = new Set(srflx.map((c) => c.url ?? '?')).size || (srflx.length ? 1 : 0)
  if (!srflx.length) return { kind: 'udp-blocked', ipv6, answered: 0, asked }
  // No NAT: the outside address is one of this PC's own addresses.
  if (srflx.some((c) => host.some((h) => h.address === c.address && h.port === c.port))) return { kind: 'open', ipv6, answered, asked }
  const byLocal = new Map<string, Set<string>>()
  for (const c of srflx) {
    const key = `${c.relatedAddress ?? '?'}:${c.relatedPort ?? '?'}`
    if (!byLocal.has(key)) byLocal.set(key, new Set())
    byLocal.get(key)!.add(`${c.address}:${c.port}`)
  }
  const symmetric = [...byLocal.values()].some((outside) => outside.size > 1)
  return { kind: symmetric ? 'symmetric' : 'cone', ipv6, answered, asked }
}

export const STUN_SERVERS = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478']

/** Gathers candidates against the STUN servers (one connection, so one local socket asks both). */
export async function runNatCheck(servers = STUN_SERVERS, timeoutMs = 6000): Promise<NatResult> {
  const pc = new RTCPeerConnection({ iceServers: servers.map((urls) => ({ urls })), iceCandidatePoolSize: 0 })
  const cands: ParsedCandidate[] = []
  try {
    pc.createDataChannel('nat-check')
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, timeoutMs)
      pc.onicecandidate = (e) => {
        if (!e.candidate) {
          clearTimeout(t)
          resolve()
          return
        }
        const c = parseCandidate(e.candidate.candidate, (e as RTCPeerConnectionIceEvent & { url?: string }).url ?? undefined)
        if (c) cands.push(c)
      }
      void pc.createOffer().then((o) => pc.setLocalDescription(o))
    })
  } finally {
    pc.close()
  }
  return classifyNat(cands, servers.length)
}

export interface AwayAdvice {
  path: 'direct' | 'relay-likely' | 'relay'
  profileId: 'balanced' | 'long-distance'
  headline: string
  points: string[]
}

/** Plain-language verdict from the NAT check, Xbox latency and the past sessions on this network. */
export function awayAdvice(nat: NatResult, xboxRttMs: number | null, wifi: boolean, past: { relay: number[]; direct: number[] }): AwayAdvice {
  const points: string[] = []
  let path: AwayAdvice['path'] = 'direct'
  if (nat.kind === 'udp-blocked') {
    path = 'relay'
    points.push('This network blocks the kind of traffic games use (UDP), so streams can only go through the relay, if at all. Hotel, school and office networks often do this; a phone hotspot usually works better.')
  } else if (nat.kind === 'symmetric') {
    path = 'relay-likely'
    points.push("This network's router changes your outside address for every destination (symmetric NAT), so a direct connection to your Xbox usually fails and the stream goes through Microsoft's relay. That adds some delay but works.")
  } else {
    points.push(nat.kind === 'open' ? 'This PC is directly on the internet, the best case for a direct connection.' : 'This network allows direct connections (its router keeps one outside address per connection).')
    points.push('Whether the stream goes direct also depends on your home network: on the Xbox, open Settings › Devices & connections › Remote features and run Test remote play.')
  }
  if (nat.ipv6) points.push('IPv6 works here, which Xbox prefers for direct connections.')
  if (xboxRttMs !== null) points.push(xboxRttMs > 120 ? `Xbox servers are ${Math.round(xboxRttMs)} ms away, which is far. Expect noticeable input delay; slower-paced games play best.` : xboxRttMs > 60 ? `Xbox servers are ${Math.round(xboxRttMs)} ms away: playable, with some delay.` : `Xbox servers are ${Math.round(xboxRttMs)} ms away: good.`)
  if (wifi) points.push('On Wi-Fi, sit close to the router or use a 5 GHz network; a cable is better still.')
  const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null)
  const r = avg(past.relay)
  const d = avg(past.direct)
  if (r !== null && d !== null) points.push(`Your past sessions: direct ${Math.round(d)} ms, relayed ${Math.round(r)} ms.`)
  const far = path !== 'direct' || (xboxRttMs ?? 0) > 60
  const headline = path === 'relay' ? 'Streaming may not work on this network' : path === 'relay-likely' ? 'Expect a relayed connection' : 'Direct connection possible'
  return { path, profileId: far ? 'long-distance' : 'balanced', headline, points }
}

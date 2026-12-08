import type { RemoteIceCandidate } from '../../shared/types'

/**
 * Xbox consoles advertise Teredo IPv6 candidates (2001:0::/32). The embedded IPv4 server/client
 * address and port are obfuscated by bit inversion (RFC 4380). Extracting them lets the client try
 * the console's public IPv4 mapping directly, which is how public clients (Greenlight, XStreaming,
 * the xbox.com web client) reach consoles across the internet.
 */
export function parseTeredo(address: string): { ipv4: string; port: number } | null {
  const expanded = expandIPv6(address)
  if (!expanded) return null
  const groups = expanded.split(':')
  if (groups[0] !== '2001' || groups[1] !== '0000') return null
  const port = ~parseInt(groups[5], 16) & 0xffff
  const hi = ~parseInt(groups[6], 16) & 0xffff
  const lo = ~parseInt(groups[7], 16) & 0xffff
  const ipv4 = [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff].join('.')
  return { ipv4, port }
}

export function expandIPv6(addr: string): string | null {
  const a = addr.replace(/^\[|\]$/g, '').split('%')[0].toLowerCase()
  if (!/^[0-9a-f:]+$/.test(a)) return null
  const halves = a.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const missing = 8 - head.length - tail.length
  if (halves.length === 1 && head.length !== 8) return null
  if (missing < 0) return null
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...tail]
  if (groups.length !== 8 || groups.some((g) => g.length > 4 || g.length === 0)) return null
  return groups.map((g) => g.padStart(4, '0')).join(':')
}

interface ParsedCandidate {
  ip: string
  port: number
  rest: string
}

const CANDIDATE_RE = /^(?:a=)?candidate:(\S+) (\d+) (\w+) (\d+) (\S+) (\d+) (.*)$/

export function parseCandidate(c: string): ParsedCandidate | null {
  const m = CANDIDATE_RE.exec(c.trim())
  if (!m) return null
  return { ip: m[5], port: parseInt(m[6], 10), rest: m[7] }
}

/**
 * Turns the console's candidate list into the list given to RTCPeerConnection.addIceCandidate:
 *  - adds IPv4 candidates derived from Teredo addresses (the mapped port, and the well-known 9002),
 *  - orders IPv4 first (or IPv6 first when preferred),
 *  - renumbers foundations/priorities so the preferred family is tried first.
 */
export function processRemoteCandidates(list: RemoteIceCandidate[], preferIPv6 = false): RTCIceCandidateInit[] {
  const parsed: ParsedCandidate[] = []
  const seen = new Set<string>()
  const add = (p: ParsedCandidate) => {
    const key = `${p.ip}:${p.port}`
    if (seen.has(key)) return
    seen.add(key)
    parsed.push(p)
  }
  for (const item of list) {
    if (!item?.candidate || item.candidate.includes('end-of-candidates')) continue
    const p = parseCandidate(item.candidate)
    if (!p) continue
    if (p.ip.toLowerCase().startsWith('2001:')) {
      const t = parseTeredo(p.ip)
      if (t) {
        add({ ip: t.ipv4, port: t.port, rest: 'typ host' })
        add({ ip: t.ipv4, port: 9002, rest: 'typ host' })
      }
    }
    add(p)
  }
  const isV6 = (ip: string) => ip.includes(':')
  parsed.sort((a, b) => {
    const av = isV6(a.ip) ? 1 : 0
    const bv = isV6(b.ip) ? 1 : 0
    return preferIPv6 ? bv - av : av - bv
  })
  return parsed.map((p, i) => ({
    candidate: `a=candidate:${i + 1} 1 UDP ${i === 0 ? 2130706431 : Math.max(1, 2130706431 - (i + 1) * 1000)} ${p.ip} ${p.port} ${p.rest}`,
    sdpMid: '0',
    sdpMLineIndex: 0
  }))
}

/**
 * Serializes local candidates exactly as the browser's RTCIceCandidate.toJSON() does, which is the
 * shape working public clients post to the gssv ICE endpoint.
 */
export function serializeLocalCandidates(cands: Pick<RTCIceCandidate, 'candidate' | 'sdpMid' | 'sdpMLineIndex' | 'usernameFragment'>[]): RemoteIceCandidate[] {
  return cands.map((c) => ({
    candidate: c.candidate,
    sdpMid: c.sdpMid,
    sdpMLineIndex: c.sdpMLineIndex,
    ...(c.usernameFragment ? { usernameFragment: c.usernameFragment } : {})
  }))
}

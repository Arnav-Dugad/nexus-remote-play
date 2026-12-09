import { describe, expect, it } from 'vitest'
import { awayAdvice, classifyNat, parseCandidate } from '../src/renderer/src/lib/natCheck'

// Documentation addresses (RFC 5737 / 3849) only.
const host = 'candidate:1 1 udp 2122260223 192.168.1.20 50000 typ host generation 0'
const host6 = 'candidate:2 1 udp 2122262783 2001:db8::20 50002 typ host generation 0'
const srflx = (port: number, url: string, rport = 50000) => parseCandidate(`candidate:3 1 udp 1686052607 203.0.113.7 ${port} typ srflx raddr 192.168.1.20 rport ${rport} generation 0`, url)!

describe('away-from-home NAT check', () => {
  it('parses candidate lines', () => {
    expect(parseCandidate(`a=${host}`)).toMatchObject({ type: 'host', protocol: 'udp', address: '192.168.1.20', port: 50000 })
    expect(srflx(61000, 'g')).toMatchObject({ type: 'srflx', relatedAddress: '192.168.1.20', relatedPort: 50000, url: 'g' })
    expect(parseCandidate('garbage')).toBeNull()
  })
  it('tells cone, symmetric, open and blocked networks apart', () => {
    const h = parseCandidate(host)!
    expect(classifyNat([h, srflx(61000, 'g'), srflx(61000, 'c')], 2)).toMatchObject({ kind: 'cone', answered: 2 })
    expect(classifyNat([h, srflx(61000, 'g'), srflx(61007, 'c')], 2).kind).toBe('symmetric')
    expect(classifyNat([h], 2)).toMatchObject({ kind: 'udp-blocked', answered: 0 })
    const open = parseCandidate('candidate:9 1 udp 2122260223 203.0.113.7 50000 typ host generation 0')!
    expect(classifyNat([open, parseCandidate('candidate:3 1 udp 1686052607 203.0.113.7 50000 typ srflx raddr 203.0.113.7 rport 50000')!], 2).kind).toBe('open')
    expect(classifyNat([h, parseCandidate(host6)!, srflx(61000, 'g')], 2).ipv6).toBe(true)
  })
  it('advises a profile and explains the path', () => {
    const cone = { kind: 'cone' as const, ipv6: false, answered: 2, asked: 2 }
    expect(awayAdvice(cone, 25, false, { relay: [], direct: [] })).toMatchObject({ path: 'direct', profileId: 'balanced' })
    expect(awayAdvice(cone, 140, false, { relay: [], direct: [] }).profileId).toBe('long-distance')
    const sym = awayAdvice({ ...cone, kind: 'symmetric' }, 40, false, { relay: [80], direct: [30] })
    expect(sym).toMatchObject({ path: 'relay-likely', profileId: 'long-distance', headline: 'Expect a relayed connection' })
    expect(sym.points.join(' ')).toContain('direct 30 ms, relayed 80 ms')
    expect(awayAdvice({ ...cone, kind: 'udp-blocked' }, null, true, { relay: [], direct: [] }).path).toBe('relay')
  })
})

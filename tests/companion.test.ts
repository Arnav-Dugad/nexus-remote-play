import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/main/log', () => ({ logger: () => ({ info: () => undefined, warn: () => undefined, error: () => undefined }) }))

describe('phone companion server', () => {
  it('picks a home-network address, skipping virtual adapters and public ones', async () => {
    const { lanAddress } = await import('../src/main/companion')
    const nic = (address: string, internal = false) => ({ address, family: 'IPv4' as const, internal, netmask: '', mac: '', cidr: null })
    expect(lanAddress({ 'vEthernet (WSL)': [nic('172.20.0.1')], 'Wi-Fi': [nic('192.168.1.20')] })).toBe('192.168.1.20')
    expect(lanAddress({ Ethernet: [nic('203.0.113.7')], Loopback: [nic('127.0.0.1', true)] })).toBeNull()
    expect(lanAddress({ Ethernet: [nic('10.0.0.5')] })).toBe('10.0.0.5')
  })

  it('answers only GET requests with the key, and serves the page and state', async () => {
    const { Companion, keyMatches } = await import('../src/main/companion')
    expect(keyMatches('abc', 'abc')).toBe(true)
    expect(keyMatches('abd', 'abc')).toBe(false)
    expect(keyMatches(null, 'abc')).toBe(false)
    const ach = vi.fn(async () => ({ earned: 1, total: 8, next: [{ name: 'First lap', description: 'Win', rarity: 62, gamerscore: 10 }] }))
    const c = new Companion(ach, () => '<!doctype html><p>page</p>')
    const info = await c.start(0, '127.0.0.1')
    const base = `http://127.0.0.1:${info.port}`
    const key = new URL(info.url).searchParams.get('k')!
    expect(key.length).toBeGreaterThanOrEqual(24)

    expect((await fetch(`${base}/`)).status).toBe(404)
    expect((await fetch(`${base}/?k=wrong`)).status).toBe(404)
    expect((await fetch(`${base}/api/state?k=${key}`, { method: 'POST' })).status).toBe(404)
    expect((await fetch(`${base}/etc/passwd?k=${key}`)).status).toBe(404)
    const page = await fetch(`${base}/?k=${key}`)
    expect(page.status).toBe(200)
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect(page.headers.get('x-frame-options')).toBe('DENY')

    c.setState({ streaming: true, title: 'Demo Racer', titleId: '1000', stats: { rttMs: 4, fps: 60, resolution: '1920x1080', bitrateKbps: 18000, lossPct: 0, stability: null } })
    const state = await (await fetch(`${base}/api/state?k=${key}`)).json()
    expect(state).toMatchObject({ streaming: true, title: 'Demo Racer', stats: { fps: 60 }, achievements: { earned: 1, total: 8 } })
    expect(ach).toHaveBeenCalledWith('1000')

    await c.stop()
    await expect(fetch(`${base}/?k=${key}`)).rejects.toThrow()
    const again = await c.start(0, '127.0.0.1')
    expect(new URL(again.url).searchParams.get('k')).not.toBe(key)
    await c.stop()
  })
})

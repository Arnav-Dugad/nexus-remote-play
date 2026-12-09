import os from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The service layer runs in Electron's main process; for tests the Electron APIs it touches are stubbed.
vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir(), isPackaged: true },
  BrowserWindow: class {},
  session: { fromPartition: () => ({ clearStorageData: async () => undefined }) },
  safeStorage: { isEncryptionAvailable: () => false },
  net: { fetch: async () => new Response(null) },
  screen: { getAllDisplays: () => [] },
  nativeImage: { createFromBuffer: () => ({ isEmpty: () => true }), createFromDataURL: () => ({ isEmpty: () => true }) },
  shell: { trashItem: async () => undefined, showItemInFolder: () => undefined }
}))

const { XboxAuth } = await import('../src/main/auth/xboxAuth')
const { XHomeClient, deviceInfoHeader, parseTitles, parseFriends, parseAchievements, parseProfile } = await import('../src/main/xbox/xhome')
const { isSafeCaptureName, safeTitle, captureName, gameOf, localStamp } = await import('../src/main/captures')
const { fitToDisplays } = await import('../src/main/windowState')
const { buildSigningPayload, generateSigningKey, signRequest, verifySignatureForTest, windowsTimestamp } = await import('../src/main/auth/signer')
const { parseNetshWlan } = await import('../src/main/diagnostics')

type Handler = (url: URL, init: RequestInit) => { status: number; body?: unknown; headers?: Record<string, string> } | undefined
const calls: { url: string; method: string; body?: string; headers: Record<string, string> }[] = []
let handler: Handler

function json(status: number, body?: unknown, headers: Record<string, string> = {}) {
  const nullBody = status === 204 || body === undefined
  return new Response(nullBody ? null : typeof body === 'string' ? body : JSON.stringify(body), { status, headers })
}

beforeEach(() => {
  calls.length = 0
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const url = new URL(input)
    calls.push({ url: input, method: init.method ?? 'GET', body: init.body as string | undefined, headers: (init.headers ?? {}) as Record<string, string> })
    const r = handler(url, init)
    if (!r) return json(404, { error: 'unhandled ' + url.pathname })
    return json(r.status, r.body, r.headers)
  })
})
afterEach(() => vi.unstubAllGlobals())

const memoryStore = () => {
  let data: unknown = null
  return { available: () => true, load: () => data, save: (d: unknown) => (data = d), clear: () => (data = null), peek: () => data }
}

const future = () => new Date(Date.now() + 3600_000).toISOString()

/** A fake Microsoft + Xbox Live + gssv backend implementing the endpoints NEXUS uses. */
function fakeXbox(opts: { pending?: number; sessionStates?: string[]; sdpPolls?: number; gsReject?: number } = {}) {
  let pending = opts.pending ?? 1
  const states = [...(opts.sessionStates ?? ['Provisioning', 'Provisioned'])]
  let sdpPolls = opts.sdpPolls ?? 1
  let gsReject = opts.gsReject ?? 0
  let deleted = false
  const h: Handler = (url, init) => {
    const p = url.pathname
    if (url.host === 'login.microsoftonline.com' && p.endsWith('/devicecode'))
      return { status: 200, body: { user_code: 'ABCD-1234', device_code: 'dev', verification_uri: 'https://www.microsoft.com/link', expires_in: 60, interval: 0.01 } }
    if (url.host === 'login.microsoftonline.com' && p.endsWith('/token')) {
      if (pending-- > 0) return { status: 400, body: { error: 'authorization_pending' } }
      return { status: 200, body: { access_token: 'AT', refresh_token: 'RT', expires_in: 3600 } }
    }
    if (url.host === 'user.auth.xboxlive.com') return { status: 200, body: { Token: 'XASU', NotAfter: future() } }
    if (url.host === 'xsts.auth.xboxlive.com') {
      const rp = JSON.parse(String(init.body)).RelyingParty
      return { status: 200, body: { Token: rp === 'http://xboxlive.com' ? 'WEB' : 'GSSV', NotAfter: future(), DisplayClaims: { xui: [{ uhs: 'UHS', gtg: 'TestTag', xid: '2535' }] } } }
    }
    if (url.host === 'xhome.gssv-play-prod.xboxlive.com' && p === '/v2/login/user')
      return { status: 200, body: { gsToken: 'GS', durationInSeconds: 14400, offeringSettings: { regions: [{ name: 'UAE', baseUri: 'https://uae.gssv.example', isDefault: true }] } } }
    if (url.host === 'uae.gssv.example') {
      const auth = (init.headers as Record<string, string>).Authorization
      if (gsReject > 0) {
        gsReject--
        return { status: 401 }
      }
      if (auth !== 'Bearer GS') return { status: 401 }
      if (p === '/v6/servers/home') return { status: 200, body: { results: [{ serverId: 'F400', deviceName: 'Jubail Series X', consoleType: 'XboxSeriesX', powerState: 'ConnectedStandby' }] } }
      if (p === '/v5/sessions/home/play') return { status: 200, body: { sessionPath: 'v5/sessions/home/S1' } }
      if (p === '/v5/sessions/home/S1/state') {
        const s = states.length > 1 ? states.shift()! : states[0]
        return { status: 200, body: s === 'Failed' ? { state: s, errorDetails: { code: 'RemotePlayDisabled', message: 'off' } } : { state: s } }
      }
      if (p === '/v5/sessions/home/S1/sdp' && init.method === 'POST') return { status: 202 }
      if (p === '/v5/sessions/home/S1/sdp') {
        if (sdpPolls-- > 0) return { status: 204 }
        return { status: 200, body: { exchangeResponse: JSON.stringify({ sdp: 'v=0\r\nanswer', status: 'success' }) } }
      }
      if (p === '/v5/sessions/home/S1/ice' && init.method === 'POST') return { status: 202 }
      if (p === '/v5/sessions/home/S1/ice') return { status: 200, body: { exchangeResponse: JSON.stringify([{ candidate: 'a=candidate:1 1 UDP 1 203.0.113.9 3074 typ host', sdpMid: '0', sdpMLineIndex: 0 }]) } }
      if (p === '/v5/sessions/home/S1/keepalive') return { status: 200 }
      if (p === '/v5/sessions/home/S1' && init.method === 'DELETE') {
        deleted = true
        return { status: 200 }
      }
    }
    if (url.host === 'xccs.xboxlive.com' && p === '/lists/devices')
      return { status: 200, body: { result: [{ id: 'F400', name: 'Jubail Series X', consoleType: 'XboxSeriesX', powerState: 'On', consoleStreamingEnabled: true, remoteManagementEnabled: true, storageDevices: [{ totalSpaceBytes: 1e12, freeSpaceBytes: 4e11 }] }] } }
    if (url.host === 'xccs.xboxlive.com' && p === '/commands') return { status: 200, body: { result: 'ok' } }
    return undefined
  }
  return { h, wasDeleted: () => deleted }
}

async function signedInAuth(fx = fakeXbox()) {
  handler = fx.h
  const store = memoryStore()
  const auth = new XboxAuth(store as never)
  auth.minPollIntervalMs = 0
  const events: string[] = []
  auth.onEvent((e) => events.push(e.type))
  const account = await auth.signInDeviceCode()
  return { auth, store, account, events, fx }
}

describe('authentication (device code flow against a mock Microsoft backend)', () => {
  it('polls until authorized, resolves the gamertag and persists only via the secure store', async () => {
    const { account, store, events } = await signedInAuth(fakeXbox({ pending: 2 }))
    expect(account).toMatchObject({ signedIn: true, gamertag: 'TestTag', xuid: '2535', method: 'device-code' })
    expect(events).toContain('device-code')
    expect(events).toContain('status')
    expect((store.peek() as { user: { refresh_token: string } }).user.refresh_token).toBe('RT')
  })

  it('builds the XBL3.0 header and exchanges a gssv streaming token with regions', async () => {
    const { auth } = await signedInAuth()
    expect(await auth.webAuthorizationHeader()).toBe('XBL3.0 x=UHS;WEB')
    const gs = await auth.getGssvToken()
    expect(gs.gsToken).toBe('GS')
    expect(gs.regions[0].baseUri).toBe('https://uae.gssv.example')
    const login = calls.find((c) => c.url.endsWith('/v2/login/user'))!
    expect(JSON.parse(login.body!)).toEqual({ token: 'GSSV', offeringId: 'xhome' })
  })

  it('does not read the credential store until first use (DPAPI is unavailable before app ready)', () => {
    let reads = 0
    const store = { available: () => true, load: () => (reads++, null), save: () => undefined, clear: () => undefined }
    const auth = new XboxAuth(store as never)
    expect(reads).toBe(0)
    expect(auth.account().signedIn).toBe(false)
    expect(reads).toBe(1)
    auth.account()
    expect(reads).toBe(1)
  })

  it('restores a persisted sign-in on the first call after startup', () => {
    const saved = { version: 1, method: 'device-code', user: { access_token: 'a', refresh_token: 'r', expires_at: Date.now() + 3600_000 }, gamertag: 'Saved', xuid: '1' }
    const auth = new XboxAuth({ available: () => true, load: () => saved, save: () => undefined, clear: () => undefined } as never)
    expect(auth.account()).toMatchObject({ signedIn: true, gamertag: 'Saved' })
  })

  it('shares one web token request between everything that starts at once', async () => {
    const { auth } = await signedInAuth()
    ;(auth as unknown as { webToken: null }).webToken = null
    const before = calls.filter((c) => c.url.includes('xsts.auth.xboxlive.com')).length
    const headers = await Promise.all([1, 2, 3, 4, 5].map(() => auth.webAuthorizationHeader()))
    expect(new Set(headers)).toEqual(new Set(['XBL3.0 x=UHS;WEB']))
    expect(calls.filter((c) => c.url.includes('xsts.auth.xboxlive.com')).length - before).toBe(1)
  })

  it('keeps the web token across a restart (in the secure store) and drops it when it is nearly expired', async () => {
    const { auth, store } = await signedInAuth()
    await auth.webAuthorizationHeader()
    expect((store.peek() as { web?: { Token: string } }).web?.Token).toBe('WEB')
    const restarted = new XboxAuth(store as never)
    const before = calls.length
    expect(await restarted.webAuthorizationHeader()).toBe('XBL3.0 x=UHS;WEB')
    expect(calls.length).toBe(before) // no network at all
    ;(store.peek() as { web: { NotAfter: string } }).web.NotAfter = new Date(Date.now() + 60_000).toISOString()
    const again = new XboxAuth(store as never)
    await again.webAuthorizationHeader()
    expect(calls.length).toBeGreaterThan(before)
  })

  it('signs out and wipes credentials', async () => {
    const { auth, store } = await signedInAuth()
    auth.signOut()
    expect(store.peek()).toBeNull()
    expect(auth.account().signedIn).toBe(false)
    await expect(auth.getWebToken()).rejects.toThrow(/sign in/i)
  })
})

describe('xHome session signaling (mock gssv service)', () => {
  it('lists consoles, merging streaming and SmartGlass data', async () => {
    const { auth } = await signedInAuth()
    const consoles = await new XHomeClient(auth).listConsoles(true)
    expect(consoles).toHaveLength(1)
    expect(consoles[0]).toMatchObject({ serverId: 'F400', name: 'Jubail Series X', powerState: 'On', remotePlayEnabled: true, wakeSupported: true })
    expect(consoles[0].storage?.free).toBe(4e11)
  })

  it('runs the full start -> provisioned -> SDP -> ICE -> keepalive -> stop flow', async () => {
    const fx = fakeXbox({ sessionStates: ['Provisioning', 'Provisioning', 'Provisioned'], sdpPolls: 2 })
    const { auth } = await signedInAuth(fx)
    const x = new XHomeClient(auth)
    const h = await x.startSession({ serverId: 'F400', resolution: '1080p', locale: 'en-US' })
    expect(h.sessionId).toBe('S1')
    const play = calls.find((c) => c.url.endsWith('/play'))!
    expect(JSON.parse(play.body!)).toMatchObject({ serverId: 'F400', settings: { osName: 'windows', sdkType: 'web', nanoVersion: 'V3;WebrtcTransport.dll' } })
    expect(JSON.parse(play.headers['X-MS-Device-Info']).dev.os.name).toBe('windows')
    expect(await x.waitProvisioned('S1')).toBe('Provisioned')
    const answer = await x.exchangeSdp('S1', 'v=0\r\noffer')
    expect(answer.sdp).toContain('answer')
    const sdpPost = calls.find((c) => c.url.endsWith('/sdp') && c.method === 'POST')!
    expect(JSON.parse(sdpPost.body!).configuration.input).toEqual({ minVersion: 1, maxVersion: 8 })
    const ice = await x.exchangeIce('S1', [{ candidate: 'candidate:1 1 udp 1 192.168.1.2 5000 typ host', sdpMid: '0', sdpMLineIndex: 0 }])
    expect(ice[0].candidate).toContain('203.0.113.9')
    await x.keepalive('S1')
    await x.stop('S1')
    expect(fx.wasDeleted()).toBe(true)
    await expect(x.keepalive('S1')).rejects.toThrow(/no longer active/)
  }, 15000)

  it('maps resolution tiers to device profiles', () => {
    expect(JSON.parse(deviceInfoHeader('720p')).dev.os.name).toBe('android')
    expect(JSON.parse(deviceInfoHeader('1080p-hq')).dev.os.name).toBe('tizen')
  })

  it('surfaces console-side failures with their error code', async () => {
    const { auth } = await signedInAuth(fakeXbox({ sessionStates: ['Failed'] }))
    const x = new XHomeClient(auth)
    await x.startSession({ serverId: 'F400', resolution: '720p', locale: 'en-US' })
    await expect(x.waitProvisioned('S1')).rejects.toMatchObject({ name: 'SessionFailedError', code: 'RemotePlayDisabled' })
  })

  it('refreshes the streaming token once on 401 and retries', async () => {
    const { auth } = await signedInAuth(fakeXbox({ gsReject: 1 }))
    const list = await new XHomeClient(auth).listConsoles(true)
    expect(list[0].serverId).toBe('F400')
    expect(calls.filter((c) => c.url.endsWith('/v2/login/user')).length).toBeGreaterThanOrEqual(2)
  })

  it('sends SmartGlass power commands with the documented envelope', async () => {
    const { auth } = await signedInAuth()
    await new XHomeClient(auth).power('F400', 'WakeUp')
    const cmd = calls.find((c) => c.url.endsWith('/commands'))!
    expect(JSON.parse(cmd.body!)).toMatchObject({ destination: 'Xbox', type: 'Power', command: 'WakeUp', linkedXboxId: 'F400' })
    expect(cmd.headers.Authorization).toBe('XBL3.0 x=UHS;WEB')
  })

  it('opens a game by Store product ID with the Shell command and rejects malformed IDs', async () => {
    const { auth } = await signedInAuth()
    const client = new XHomeClient(auth)
    await client.launchTitle('F400', '9NBLGGH4R315')
    const cmd = calls.find((c) => c.url.endsWith('/commands'))!
    expect(JSON.parse(cmd.body!)).toMatchObject({ destination: 'Xbox', type: 'Shell', command: 'ActivateApplicationWithOneStoreProductId', parameters: [{ oneStoreProductId: '9NBLGGH4R315' }], linkedXboxId: 'F400' })
    await expect(client.launchTitle('F400', '../../x')).rejects.toThrow()
  })
})

describe('request signing', () => {
  it('builds the documented byte layout and produces verifiable ES256 signatures', () => {
    const ts = windowsTimestamp(Date.UTC(2026, 0, 1))
    const payload = buildSigningPayload('POST', 'https://sisu.xboxlive.com/authorize?x=1', '', '{"a":1}', ts)
    expect(payload.readInt32BE(0)).toBe(1)
    expect(payload.readBigUInt64BE(5)).toBe(ts)
    expect(payload.subarray(14, 18).toString()).toBe('POST')
    expect(payload.includes(Buffer.from('/authorize\0'))).toBe(true)
    expect(payload.includes(Buffer.from('x=1'))).toBe(false) // query string is not signed
    const key = generateSigningKey()
    const sig = signRequest(key, 'https://sisu.xboxlive.com/authorize', '', '{"a":1}')
    expect(Buffer.from(sig, 'base64').length).toBe(12 + 64)
    expect(verifySignatureForTest(key, 'https://sisu.xboxlive.com/authorize', '', '{"a":1}', sig)).toBe(true)
    expect(verifySignatureForTest(key, 'https://sisu.xboxlive.com/authorize', '', '{"a":2}', sig)).toBe(false)
  })
})

describe('network diagnostics parsing', () => {
  it('parses netsh wlan output', () => {
    const out = `
    Name                   : Wi-Fi
    State                  : connected
    SSID                   : HomeNet
    Radio type             : 802.11ax
    Band                   : 5 GHz
    Channel                : 44
    Receive rate (Mbps)    : 1201
    Transmit rate (Mbps)   : 960.5
    Signal                 : 92%`
    const w = parseNetshWlan(out)
    expect(w).toMatchObject({ connected: true, ssid: 'HomeNet', band: '5 GHz', signalPct: 92, receiveRateMbps: 1201, transmitRateMbps: 960.5 })
    expect(parseNetshWlan('There is no wireless interface on the system.').connected).toBe(false)
  })
})

describe('title history parsing', () => {
  it('forces https, prefers box art, sorts newest first and drops malformed rows', () => {
    const out = parseTitles([
      { titleId: 1, name: 'Older', displayImage: 'http://img.example/older.png', titleHistory: { lastTimePlayed: '2026-01-01T00:00:00Z' }, devices: ['XboxSeries'] },
      { titleId: '2', name: 'Newer', displayImage: 'https://img.example/d.png', images: [{ type: 'BoxArt', url: 'http://img.example/box.png' }], titleHistory: { lastTimePlayed: '2026-06-01T00:00:00Z' } },
      { titleId: 3 } as never,
      { titleId: 4, name: 'Bad image', displayImage: 'javascript:alert(1)' }
    ])
    expect(out.map((t) => t.name)).toEqual(['Newer', 'Older', 'Bad image'])
    expect(out[0].image).toBe('https://img.example/box.png')
    expect(out[1].image).toBe('https://img.example/older.png')
    expect(out[2].image).toBeUndefined()
    expect(out[0].titleId).toBe('2')
    expect(out[1].devices).toEqual(['XboxSeries'])
  })
})

describe('capture file names', () => {
  it('accepts names the app writes and rejects traversal or odd extensions', () => {
    expect(isSafeCaptureName('Arnav-Xbox-Streaming-2026-12-08-08-51-59.mp4')).toBe(true)
    expect(isSafeCaptureName('Screenshot 2026-12-08.png')).toBe(true)
    expect(isSafeCaptureName('clip.webm')).toBe(true)
    for (const bad of ['../secret.png', '..\\x.png', 'a/b.png', '.hidden.png', 'x.exe', 'x.png.lnk', '', 'C:x.png']) {
      expect(isSafeCaptureName(bad)).toBe(false)
    }
  })
})

describe('window placement', () => {
  const displays = [{ x: 0, y: 0, width: 1920, height: 1040 }]
  it('keeps a window that is on screen', () => {
    expect(fitToDisplays({ x: 100, y: 50, width: 1400, height: 900, maximized: false }, displays)).toEqual({ x: 100, y: 50, width: 1400, height: 900, maximized: false })
  })
  it('drops the position when its monitor is gone, keeping size and maximized', () => {
    expect(fitToDisplays({ x: 2500, y: 100, width: 1400, height: 900, maximized: true }, displays)).toEqual({ width: 1400, height: 900, maximized: true })
  })
  it('enforces the minimum size', () => {
    const r = fitToDisplays({ x: 0, y: 0, width: 300, height: 200, maximized: false }, displays)
    expect([r.width, r.height]).toEqual([1024, 640])
  })
})

describe('mini player placement', async () => {
  const { miniBounds } = await import('../src/main/miniPlayer')
  it('is 16:9 in the bottom-right corner of the work area, 24 px in', () => {
    expect(miniBounds({ x: 0, y: 0, width: 1920, height: 1040 })).toEqual({ x: 1416, y: 746, width: 480, height: 270 })
    // Second monitor to the left, with a top taskbar.
    expect(miniBounds({ x: -1280, y: 40, width: 1280, height: 984 })).toEqual({ x: -504, y: 730, width: 480, height: 270 })
  })
  it('never takes more than 60 % of a small screen', () => {
    expect(miniBounds({ x: 0, y: 0, width: 600, height: 400 }).width).toBe(360)
  })
})

describe('title store IDs', () => {
  it('prefers the productId decoration, falls back to the Bing ID, ignores anything malformed', () => {
    const [a, b, c] = parseTitles([
      { titleId: 1, name: 'A', productId: '9NBLGGH4R315', bingId: 'C0000000000X', titleHistory: { lastTimePlayed: '2026-03-01T00:00:00Z' } },
      { titleId: 2, name: 'B', bingId: 'BT5P2X999VH2', titleHistory: { lastTimePlayed: '2026-02-01T00:00:00Z' } },
      { titleId: 3, name: 'C', productId: 'not-an-id', titleHistory: { lastTimePlayed: '2026-01-01T00:00:00Z' } }
    ])
    expect(a.productId).toBe('9NBLGGH4R315')
    expect(b.productId).toBe('BT5P2X999VH2')
    expect(c.productId).toBeUndefined()
  })
})

describe('friends presence', () => {
  it('orders players, then online, then favourites, and only keeps safe gamerpics', () => {
    const list = parseFriends([
      { xuid: '1', gamertag: 'Zed', presenceState: 'Offline', presenceText: 'Last seen 1h ago', isFavorite: true, displayPicRaw: 'http://images-eds.xboxlive.com/image?url=abc' },
      { xuid: '2', modernGamertag: 'Ann', presenceState: 'Online', presenceText: 'Online', displayPicRaw: 'https://evil.example/x.png' },
      { xuid: '3', gamertag: 'Bob', presenceState: 'Online', presenceText: 'Playing', presenceDetails: [{ IsGame: false, PresenceText: 'Home' }, { IsGame: true, State: 'Active', PresenceText: 'Demo Racer' }] },
      { xuid: 'abc', gamertag: 'Bad' },
      { xuid: '4' }
    ])
    expect(list.map((f) => f.gamertag)).toEqual(['Bob', 'Ann', 'Zed'])
    expect(list[0]).toMatchObject({ online: true, playing: 'Demo Racer', status: 'Demo Racer' })
    expect(list[1].picture).toBeUndefined()
    expect(list[2].picture).toBe('https://images-eds-ssl.xboxlive.com/image?url=abc')
    expect(list[2]).toMatchObject({ online: false, favorite: true, status: 'Last seen 1h ago' })
  })
})

describe('achievements', () => {
  it('summarises progress, hides secret text, orders likely-next first and unlocked newest first', () => {
    const s = parseAchievements('123', [
      { id: 1, name: 'First steps', description: 'Did it', progressState: 'Achieved', progression: { timeUnlocked: '2026-01-02T00:00:00Z' }, rewards: [{ type: 'Gamerscore', value: '10' }], rarity: { currentPercentage: 80 } },
      { id: 2, name: 'Hidden', description: 'Beat the boss', lockedDescription: 'Spoiler', isSecret: true, progressState: 'NotStarted', rewards: [{ type: 'Gamerscore', value: '50' }], rarity: { currentPercentage: 3 } },
      { id: 3, name: 'Common', description: 'x', lockedDescription: 'Win a race', progressState: 'InProgress', rewards: [{ type: 'Gamerscore', value: '20' }], rarity: { currentPercentage: 40 }, mediaAssets: [{ type: 'Icon', url: 'https://evil.example/i.png' }] },
      { id: 4, name: 'Latest', description: 'Done again', progressState: 'Achieved', progression: { timeUnlocked: '2026-03-01T00:00:00Z' }, rewards: [{ type: 'Gamerscore', value: '15' }] },
      { name: 'no id' }
    ])
    expect(s).toMatchObject({ titleId: '123', earned: 2, total: 4, gamerscore: 25, maxGamerscore: 95 })
    expect(s.list.map((a) => a.name)).toEqual(['Common', 'Hidden', 'Latest', 'First steps'])
    expect(s.list[0].description).toBe('Win a race')
    expect(s.list[0].icon).toBeUndefined()
    expect(s.list[1].description).toBe('Secret achievement')
    expect(s.list[3].description).toBe('Did it')
  })
})

describe('capture names by game', () => {
  it('keeps titles readable and safe, falls back to the app name', () => {
    expect(safeTitle('Forza Horizon 5')).toBe('Forza Horizon 5')
    expect(safeTitle('Pokémon: Legends™ / Arceus')).toBe('Pokemon Legends Arceus')
    expect(safeTitle('../../etc/passwd')).toBe('etc passwd')
    expect(safeTitle('ゼルダ')).toBe('')
    expect(safeTitle(undefined)).toBe('')
  })
  it('builds local-time names that pass the guard, avoid collisions and map back to the game', () => {
    const d = new Date(2026, 11, 8, 14, 3, 22)
    expect(localStamp(d)).toBe('2026-12-08 14-03-22')
    const dir = os.tmpdir()
    const name = captureName(dir, 'Halo: Infinite', 'png', d)
    expect(name).toBe('Halo Infinite 2026-12-08 14-03-22.png')
    expect(isSafeCaptureName(name)).toBe(true)
    expect(gameOf(name)).toBe('Halo Infinite')
    expect(gameOf('Halo Infinite 2026-12-08 14-03-22-2.mp4')).toBe('Halo Infinite')
    expect(gameOf(captureName(dir, null, 'mp4', d))).toBeUndefined()
    expect(gameOf('Arnav-Xbox-Streaming-2026-12-08-08-51-59.mp4')).toBeUndefined()
  })
})

describe('title lookups during a stream', () => {
  it('never asks Xbox Live about the Home screen and asks only once about unknown titles', async () => {
    const fx = fakeXbox()
    const { auth } = await signedInAuth(fx)
    const base = fx.h
    handler = (url, init) => (url.host === 'titlehub.xboxlive.com' ? { status: 404, body: '' } : base(url, init))
    const client = new XHomeClient(auth)
    calls.length = 0
    expect(await client.lookupTitle('2535', '00000000')).toBeNull()
    expect(await client.lookupTitle('2535', '0x0')).toBeNull()
    expect(calls.filter((c) => c.url.includes('titlehub')).length).toBe(0)
    expect(await client.lookupTitle('2535', '1234')).toBeNull()
    expect(await client.lookupTitle('2535', '1234')).toBeNull()
    expect(calls.filter((c) => c.url.includes('titlehub')).length).toBe(1)
  })
})

describe('Windows GPU preference', async () => {
  const { registryValue } = await import('../src/main/gpuPreference')
  it('maps the setting to the value Windows Graphics settings uses', () => {
    expect(registryValue('high-performance')).toBe('GpuPreference=2;')
    expect(registryValue('low-power')).toBe('GpuPreference=1;')
    expect(registryValue('system')).toBeNull()
  })
})

describe('game theme colour', async () => {
  const { dominantColor } = await import('../src/main/artColor')
  const img = (pixels: [number, number, number][]) => {
    const buf = new Uint8Array(pixels.length * 4)
    pixels.forEach(([r, g, b], i) => buf.set([b, g, r, 255], i * 4))
    return buf
  }
  it('picks the vivid hue over dark and grey pixels, readable on dark backgrounds', () => {
    const px: [number, number, number][] = [...Array(60).fill([10, 10, 10]), ...Array(30).fill([128, 128, 128]), ...Array(10).fill([200, 40, 30])]
    const hex = dominantColor(img(px), 10, 10)!
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
    expect(r).toBeGreaterThan(150)
    expect(r).toBeGreaterThan(g * 2)
    expect(r).toBeGreaterThan(b * 2)
  })
  it('returns null for greyscale art', () => {
    expect(dominantColor(img(Array(100).fill([90, 90, 92])), 10, 10)).toBeNull()
  })
})

describe('player profile', () => {
  it('reads Gamerscore, gamertag and a safe gamerpic', () => {
    expect(parseProfile([{ id: 'Gamertag', value: 'Arnav' }, { id: 'Gamerscore', value: '24680' }, { id: 'GameDisplayPicRaw', value: 'http://images-eds.xboxlive.com/image?url=x' }])).toEqual({ gamertag: 'Arnav', gamerscore: 24680, picture: 'https://images-eds-ssl.xboxlive.com/image?url=x' })
    expect(parseProfile([{ id: 'Gamerscore', value: 'lots' }])).toMatchObject({ gamerscore: 0, picture: undefined })
  })
})

describe('store catalog and console library', async () => {
  const { parseProduct } = await import('../src/main/storeCatalog')
  const { parseInstalled } = await import('../src/main/xbox/xhome')
  it('reads a Store listing with HTTPS art from the Store image host only', () => {
    const d = parseProduct({
      ProductId: '9NKX70BBCDRN',
      LocalizedProperties: [
        {
          ProductTitle: 'Forza Horizon 5 Standard Edition',
          ShortDescription: 'Drive.',
          DeveloperName: 'Playground Games',
          Images: [
            { ImagePurpose: 'Screenshot', Uri: '//store-images.s-microsoft.com/image/a', Width: 3840 },
            // The same screenshot again for the other platform (as the real catalog lists it).
            { ImagePurpose: 'Screenshot', Uri: '//store-images.s-microsoft.com/image/a', Width: 3840 },
            { ImagePurpose: 'SuperHeroArt', Uri: '//store-images.s-microsoft.com/image/b', Width: 3840 },
            { ImagePurpose: 'BoxArt', Uri: 'https://evil.example/x.png', Width: 1080 },
            { ImagePurpose: 'Poster', Uri: '//store-images.s-microsoft.com/image/c', Width: 720 }
          ]
        }
      ],
      Properties: { Category: 'Racing & flying' },
      MarketProperties: [{ OriginalReleaseDate: '2021-11-09T05:00:00Z' }]
    })!
    expect(d.title).toBe('Forza Horizon 5')
    expect(d.hero).toBe('https://store-images.s-microsoft.com/image/b')
    expect(d.boxArt).toBe('https://store-images.s-microsoft.com/image/c')
    expect(d.screenshots).toEqual(['https://store-images.s-microsoft.com/image/a'])
    expect(new Date(d.released!).getUTCFullYear()).toBe(2021)
    expect(parseProduct({ ProductId: 'X' })).toBeNull()
  })
  it('lists installed games without add-ons, most recently used first', () => {
    const list = parseInstalled([
      { name: 'Old', titleId: 1, isGame: true, sizeInBytes: 5e9, lastActiveTime: '2026-01-01T00:00:00Z', oneStoreProductId: '9NKX70BBCDRN' },
      { name: 'New', titleId: 2, isGame: true, sizeInBytes: 9e9, lastActiveTime: '2026-06-01T00:00:00Z', oneStoreProductId: 'bad' },
      { name: 'Expansion', titleId: 3, isGame: true, contentType: 'Dlc', parentId: 'x' },
      { name: '', titleId: 4 }
    ])
    expect(list.map((a) => a.name)).toEqual(['New', 'Old'])
    expect(list[0].productId).toBeUndefined()
    expect(list[1]).toMatchObject({ titleId: '1', productId: '9NKX70BBCDRN', sizeBytes: 5e9 })
  })
})

describe('library classification (real-console report)', async () => {
  const { parseInstalled } = await import('../src/main/xbox/xhome')
  const { parseProduct } = await import('../src/main/storeCatalog')
  it('treats content type Game as a game and hides the shared placeholder date', () => {
    const d = '2019-12-13T10:00:00Z'
    const list = parseInstalled([
      { name: 'GTA', titleId: 1, contentType: 'Game', lastActiveTime: '2026-11-28T20:00:00Z' },
      { name: 'YouTube', titleId: 2, contentType: 'App', lastActiveTime: d },
      { name: 'Netflix', titleId: 3, contentType: 'App', lastActiveTime: d },
      { name: 'Spotify', titleId: 4, contentType: 'App', lastActiveTime: d }
    ])
    expect(list[0]).toMatchObject({ name: 'GTA', isGame: true })
    expect(list.filter((a) => !a.isGame).every((a) => a.lastActive === undefined)).toBe(true)
  })
  it('reads the Store kind and falls back to tile or logo art for apps', () => {
    const app = parseProduct({ ProductId: '9WZDNCRF0083', ProductKind: 'Application', LocalizedProperties: [{ ProductTitle: 'Messenger', Images: [{ ImagePurpose: 'Logo', Uri: '//store-images.s-microsoft.com/image/logo' }] }] })!
    expect(app.kind).toBe('app')
    expect(app.boxArt).toBe('https://store-images.s-microsoft.com/image/logo')
    expect(parseProduct({ ProductId: '9NKX70BBCDRN', ProductKind: 'Game', LocalizedProperties: [{ ProductTitle: 'X' }] })!.kind).toBe('game')
  })
})

describe('real achievement numbers and playtime (from a real-account check)', async () => {
  const { parseAchievementHistory, parseMinutesPlayed, mergeTitleProgress } = await import('../src/main/xbox/xhome')
  it('merges modern and Xbox 360 history, preferring the modern entry', () => {
    const m = parseAchievementHistory(
      [{ titleId: 2154930, earnedAchievements: 95, currentGamerscore: 1740, maxGamerscore: 3000 }],
      [
        { titleId: 1297287815, currentAchievements: 2, totalAchievements: 50, currentGamerscore: 35, totalGamerscore: 1000 },
        { titleId: 2154930, currentAchievements: 1, totalAchievements: 9, currentGamerscore: 1, totalGamerscore: 9 }
      ]
    )
    expect(m.get('2154930')).toEqual({ earned: 95, gamerscore: 1740, maxGamerscore: 3000 })
    expect(m.get('1297287815')).toEqual({ earned: 2, total: 50, gamerscore: 35, maxGamerscore: 1000 })
  })
  it('reads MinutesPlayed and skips titles without a value', () => {
    const m = parseMinutesPlayed({ statlistscollection: [{ stats: [{ titleid: '1615644955', name: 'MinutesPlayed', value: '1415' }, { titleid: '1560034050', name: 'MinutesPlayed' }] }] })
    expect([...m]).toEqual([['1615644955', 1415]])
  })
  it('replaces missing title-history numbers with the real ones and uses Gamerscore progress', () => {
    const titles = [
      { titleId: '1', name: 'Forza', devices: ['XboxSeries'] },
      { titleId: '2', name: 'Fortnite', devices: ['XboxSeries'], achievements: { earned: 0, total: 45, gamerscore: 0, maxGamerscore: 1000 }, progress: 0 }
    ]
    const out = mergeTitleProgress(titles, new Map([['1', { earned: 48, gamerscore: 820, maxGamerscore: 1000 }]]), new Map([['1', 600]]))
    expect(out[0]).toMatchObject({ achievements: { earned: 48, gamerscore: 820, maxGamerscore: 1000 }, progress: 82, minutesPlayed: 600 })
    expect(out[1]).toMatchObject({ achievements: { earned: 0, total: 45 }, progress: 0 })
  })
})

describe('store placeholder release dates', async () => {
  const { parseProduct } = await import('../src/main/storeCatalog')
  it('hides the year-9998 placeholder used for unannounced releases', () => {
    const d = parseProduct({ ProductId: '9NL3WWNZLZZN', LocalizedProperties: [{ ProductTitle: 'GTA VI' }], MarketProperties: [{ OriginalReleaseDate: '9998-12-30T00:00:00Z' }] })!
    expect(d.released).toBeUndefined()
  })
})

describe('saved tokens', () => {
  it('forgets a rejected web token so the next request gets a new one', async () => {
    const { auth, store } = await signedInAuth()
    await auth.webAuthorizationHeader()
    expect(auth.invalidateWebToken()).toBe(true)
    expect((store.peek() as { web?: unknown }).web).toBeUndefined()
    expect(auth.invalidateWebToken()).toBe(false) // nothing left: the caller must not loop
    const before = calls.filter((c) => c.url.includes('xsts.auth.xboxlive.com')).length
    await auth.webAuthorizationHeader()
    expect(calls.filter((c) => c.url.includes('xsts.auth.xboxlive.com')).length).toBe(before + 1)
  })

  it('keeps the streaming token across a restart', async () => {
    const { auth, store } = await signedInAuth()
    await auth.getGssvToken()
    const restarted = new XboxAuth(store as never)
    const before = calls.length
    expect((await restarted.getGssvToken()).gsToken).toBe('GS')
    expect(calls.length).toBe(before)
    restarted.invalidateStreamingToken()
    expect((store.peek() as { gssv?: unknown }).gssv).toBeUndefined()
  })
})

describe('token refresh', () => {
  it('keeps a still-valid web token when the Microsoft token is refreshed', async () => {
    const { auth, store } = await signedInAuth()
    await auth.webAuthorizationHeader()
    const creds = store.peek() as { user: { expires_at: number } }
    creds.user.expires_at = Date.now() - 1000 // the Microsoft token has expired overnight
    const restarted = new XboxAuth(store as never)
    restarted.minPollIntervalMs = 0
    await restarted.getGssvToken(true) // needs a fresh user token: refreshes
    const before = calls.filter((c) => c.url.includes('xsts.auth.xboxlive.com')).length
    expect(await restarted.webAuthorizationHeader()).toBe('XBL3.0 x=UHS;WEB')
    expect(calls.filter((c) => c.url.includes('xsts.auth.xboxlive.com')).length).toBe(before) // no new web XSTS
  })
})

describe('problem report issue link', async () => {
  const { issueUrl } = await import('../src/main/problemReport')
  it('fills in a short, redacted summary and stays within GitHub link limits', () => {
    const report = {
      app: { version: '0.65.0', os: '10.0.26300' },
      hardware: { gpus: [{ device: 'NVIDIA GeForce RTX 4060 Laptop GPU', active: true }], displays: [{ width: 1920, height: 1200, refreshHz: 165, primary: true }] },
      sessions: [{ summary: { resolution: '1280x720', resolutionsSeen: [{ resolution: '1280x720' }], medianRttMs: 2, stabilityScore: 97, lossPct: 0, codec: 'H264 Main L4.2', candidateType: 'host' }, endReason: 'user', startedAt: 0, endedAt: 120_000 }],
      logs: Array.from({ length: 50 }, (_, i) => ({ level: i % 2 ? 'warn' : 'info', scope: 'http', message: `GET titlehub.xboxlive.com/users/xuid(2535417658439558)/x -> 500 ${'z'.repeat(400)}` }))
    }
    const url = issueUrl('Picture froze\nthen it disconnected. Mail me at a@b.com', report, 'report-1.json')
    expect(url.startsWith('https://github.com/Arnav-Dugad/nexus-remote-play/issues/new?title=Picture%20froze&body=')).toBe(true)
    const body = decodeURIComponent(url.split('&body=')[1])
    expect(body).toContain('1280x720 · H264 Main L4.2 · 2 ms · stability 97')
    expect(body).toContain('RTX 4060')
    expect(body).not.toContain('2535417658439558')
    expect(body).not.toContain('a@b.com')
    expect(url.length).toBeLessThan(8000)
  })
})

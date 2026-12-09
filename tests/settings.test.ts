import { describe, expect, it } from 'vitest'
import { BUILT_IN_PROFILES, getProfile, parseProfileImport, sanitizeProfileSettings, serializeProfile } from '../src/shared/profiles'
import { DEFAULT_SETTINGS, sanitizeSettings, validateSettings } from '../src/shared/settings'
import { redactIp, redactString, redactValue } from '../src/shared/redact'

describe('settings persistence & validation', () => {
  it('returns defaults for garbage input', () => {
    expect(validateSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(validateSettings('nope')).toEqual(DEFAULT_SETTINGS)
    expect(validateSettings({ controller: 5, audio: [] })).toEqual(DEFAULT_SETTINGS)
  })

  it('round-trips through JSON unchanged', () => {
    const s = validateSettings({ ...DEFAULT_SETTINGS, lastConsoleId: 'F4000ABC', autoReconnect: false })
    expect(validateSettings(JSON.parse(JSON.stringify(s)))).toEqual(s)
  })

  it('clamps out-of-range values and rejects unknown enums', () => {
    const s = validateSettings({
      controller: { leftStickDeadzone: 9, mouse: { sensitivity: -3, curve: 9 }, mouseMap: { Left: 'Teleport', Right: 'A' }, keyMap: { KeyW: 'LeftStickUp', KeyX: 'FireMissiles' } },
      audio: { volume: 7 },
      display: { overlayLevel: 'ultra', overlayOpacity: 0 },
      gpuPreference: 'quantum',
      maxReconnectAttempts: 1000,
      locale: '../../etc'
    })
    expect(s.controller.leftStickDeadzone).toBe(0.5)
    expect(s.controller.mouse.sensitivity).toBe(0.1)
    expect(s.controller.mouse.curve).toBe(2)
    expect(s.controller.mouseMap.Left).toBe('RightTrigger')
    expect(s.controller.mouseMap.Right).toBe('A')
    expect(s.controller.keyMap).toEqual({ KeyW: 'LeftStickUp' })
    expect(s.audio.volume).toBe(1)
    expect(s.display.overlayLevel).toBe('minimal')
    expect(s.display.overlayOpacity).toBe(0.2)
    expect(s.gpuPreference).toBe('high-performance')
    expect(s.maxReconnectAttempts).toBe(20)
    expect(s.locale).toBe('en-US')
  })

  it('migrates keyboard & mouse settings saved by 0.1/0.2', () => {
    const enabled = validateSettings({ controller: { keyboardMouse: true, mouseSensitivity: 2.5 } })
    expect(enabled.controller.kbmMode).toBe('on')
    expect(enabled.controller.mouse.sensitivity).toBe(2.5)
    const untouched = validateSettings({ controller: { keyboardMouse: false } })
    expect(untouched.controller.kbmMode).toBe('auto')
    expect(validateSettings({}).controller.kbmMode).toBe('auto')
  })

  it('only accepts stun/turn ICE servers and only forces relay when a TURN server exists', () => {
    const s = validateSettings({ network: { iceServers: [{ urls: 'http://evil' }, { urls: 'stun:stun.example.org:3478' }], forceRelay: true } })
    expect(s.network.iceServers).toEqual([{ urls: 'stun:stun.example.org:3478' }])
    expect(s.network.forceRelay).toBe(false)
    const t = validateSettings({ network: { iceServers: [{ urls: 'turn:relay.example.org:3478', username: 'u', credential: 'p' }], forceRelay: true } })
    expect(t.network.forceRelay).toBe(true)
  })
})

describe('streaming profiles', () => {
  it('ships the four tuned built-in profiles with the expected character', () => {
    expect(BUILT_IN_PROFILES.map((p) => p.id)).toEqual(['competitive', 'balanced', 'cinematic', 'long-distance'])
    const comp = getProfile('competitive', [])
    expect(comp.settings.renderMode).toBe('direct')
    expect(comp.settings.jitterBufferTargetMs).toBe(0)
    expect(getProfile('cinematic', []).settings.resolution).toBe('1080p-hq')
    expect(getProfile('long-distance', []).settings.conservativeAdaptation).toBe(true)
    expect(getProfile('missing', []).id).toBe('balanced')
  })

  it('exports and imports a profile, assigning a unique id', () => {
    const custom = { ...BUILT_IN_PROFILES[1], id: 'custom-mine', name: 'Mine', builtIn: false }
    const json = serializeProfile(custom)
    const imported = parseProfileImport(json, ['custom-mine'])
    expect(imported.id).toBe('custom-mine-2')
    expect(imported.name).toBe('Mine')
    expect(imported.builtIn).toBe(false)
    expect(imported.settings).toEqual(custom.settings)
  })

  it('rejects files that are not NEXUS profiles and sanitizes hostile values', () => {
    expect(() => parseProfileImport('{}', [])).toThrow(/not a streaming profile/)
    expect(() => parseProfileImport('{{', [])).toThrow(/not valid JSON/)
    const p = sanitizeProfileSettings({ resolution: '8k', sharpness: 99, maxBitrateKbps: -5, renderMode: 'magic' })
    expect(p.resolution).toBe('1080p')
    expect(p.sharpness).toBe(1)
    expect(p.maxBitrateKbps).toBe(0)
    expect(p.renderMode).toBe('enhanced')
  })
})

describe('privacy redaction', () => {
  it('redacts tokens, auth headers, emails, OAuth codes and public IPs', () => {
    const jwt = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlLXZhbHVl'
    const input = `Authorization: Bearer abc.def-123 XBL3.0 x=123456;${jwt} user me@example.com ip 203.0.113.77 lan 192.168.1.20 redirect ?code=M.C123_abc&state=xyz "refresh_token":"M.R3_BAY.secret"`
    const out = redactString(input)
    expect(out).not.toContain('abc.def-123')
    expect(out).not.toContain(jwt)
    expect(out).not.toContain('me@example.com')
    expect(out).not.toContain('203.0.113.77')
    expect(out).toContain('192.168.1.20')
    expect(out).not.toContain('M.C123_abc')
    expect(out).not.toContain('M.R3_BAY.secret')
  })

  it('redacts sensitive object keys recursively', () => {
    const v = redactValue({ gsToken: 'x', nested: { refresh_token: 'y', gamertag: 'Arnav', fps: 60 }, list: [{ Authorization: 'z' }] }) as Record<string, any>
    expect(v.gsToken).toBe('[redacted]')
    expect(v.nested.refresh_token).toBe('[redacted]')
    expect(v.nested.gamertag).toBe('[redacted]')
    expect(v.nested.fps).toBe(60)
    expect(v.list[0].Authorization).toBe('[redacted]')
  })

  it('masks Wi-Fi network names and console identifiers in reports', () => {
    const v = redactValue({ wifi: { ssid: 'HomeNet', signalPct: 90 }, consoleId: 'F4000ABC', serverId: 'F4000ABC' }) as Record<string, any>
    expect(v.wifi.ssid).toBe('[redacted]')
    expect(v.wifi.signalPct).toBe(90)
    expect(v.consoleId).toBe('[redacted]')
    expect(v.serverId).toBe('[redacted]')
  })

  it('keeps private addresses and masks public ones', () => {
    expect(redactIp('10.0.0.4')).toBe('10.0.0.4')
    expect(redactIp('8.8.4.4')).toBe('8.8.x.x')
    expect(redactIp('fe80::1')).toBe('fe80::1')
    expect(redactIp('2405:201:abcd::1')).toBe('2405:201:x:x:x:x')
  })
})

describe('interface preferences', () => {
  it('clamps and snaps interface size, defaults sounds on and app full screen off', () => {
    expect(sanitizeSettings({ uiScale: 9 }).uiScale).toBe(1.5)
    expect(sanitizeSettings({ uiScale: 0.1 }).uiScale).toBe(0.8)
    expect(sanitizeSettings({ uiScale: 1.123 }).uiScale).toBe(1.1)
    expect(sanitizeSettings({ uiScale: 'big' }).uiScale).toBe(1)
    expect(sanitizeSettings({}).uiSounds).toBe(true)
    expect(sanitizeSettings({ uiSounds: false }).uiSounds).toBe(false)
    expect(sanitizeSettings({}).display.launchFullscreen).toBe(false)
  })
})

describe('taskbar launch actions', async () => {
  const { parseLaunchAction } = await import('../src/main/launchAction')
  it('accepts console play and known pages only', () => {
    expect(parseLaunchAction(['app.exe', '--nx-action=play:F4001234ABCD'])).toBe('play:F4001234ABCD')
    expect(parseLaunchAction(['app.exe', '--nx-action=page:captures'])).toBe('page:captures')
    expect(parseLaunchAction(['app.exe', '--nx-action=page:../../etc'])).toBeNull()
    expect(parseLaunchAction(['app.exe', '--nx-action=play:x;calc'])).toBeNull()
    expect(parseLaunchAction(['app.exe', '--nx-action=run:calc'])).toBeNull()
    expect(parseLaunchAction(['app.exe'])).toBeNull()
  })
})

describe('per-game setups', async () => {
  const { sanitizePerGame } = await import('../src/shared/settings')
  it('keeps valid entries and drops malformed ones', () => {
    const out = sanitizePerGame({
      '1234': { name: 'Racer', profileId: 'competitive', kbmLayout: 'driving' },
      '99': { name: 'Odd', kbmLayout: 'flying', profileId: 7 },
      'abc': { name: 'Bad id' },
      '55': { profileId: 'x' }
    })
    expect(out).toEqual({ '1234': { name: 'Racer', profileId: 'competitive', kbmLayout: 'driving' }, '99': { name: 'Odd' } })
    expect(sanitizePerGame('nope')).toEqual({})
  })
})

describe('profiles per network', async () => {
  const { sanitizeNetworkProfiles } = await import('../src/shared/settings')
  const { networkKey } = await import('../src/renderer/src/lib/network')
  it('stores only ethernet or hashed Wi-Fi keys, never a network name', async () => {
    const k = await networkKey({ connectionType: 'wifi', wifi: { ssid: 'My Home WiFi' } })
    expect(k).toMatch(/^wifi:[0-9a-f]{16}$/)
    expect(k).not.toContain('Home')
    expect(await networkKey({ connectionType: 'wifi', wifi: { ssid: 'My Home WiFi' } })).toBe(k)
    expect(await networkKey({ connectionType: 'ethernet' })).toBe('ethernet')
    expect(await networkKey({ connectionType: 'unknown' })).toBeNull()
    expect(sanitizeNetworkProfiles({ ethernet: 'competitive', [k!]: 'balanced', 'wifi:My Home WiFi': 'x', bad: 'y' })).toEqual({ ethernet: 'competitive', [k!]: 'balanced' })
  })
})

describe('moving a setup to another PC', async () => {
  const { buildBackup, parseBackup, mergeImportedSettings, validImage, summarize } = await import('../src/main/backup')
  const base = sanitizeSettings({})
  it('keeps this PC’s device choices and merges custom profiles', () => {
    const here = validateSettings({ gpuPreference: 'low-power', audio: { outputDeviceId: 'here-speakers' }, display: { overlayPosition: { x: 5, y: 6 } }, customProfiles: [{ ...BUILT_IN_PROFILES[0], id: 'custom-local', name: 'Local', builtIn: false }] })
    const other = validateSettings({ gpuPreference: 'high-performance', audio: { outputDeviceId: 'other-headset', volume: 0.5 }, perGame: { '1234': { name: 'Racer', profileId: 'competitive' } }, customProfiles: [{ ...BUILT_IN_PROFILES[1], id: 'custom-arnav', name: 'Arnav Preset', builtIn: false }] })
    const m = mergeImportedSettings(here, other)
    // Graphics card and audio device are chosen automatically on every PC now.
    expect(m.gpuPreference).toBe('high-performance')
    expect(m.audio.outputDeviceId).toBe('')
    expect(m.audio.volume).toBe(0.5)
    expect(m.display.overlayPosition).toEqual({ x: 5, y: 6 })
    expect(m.perGame['1234'].name).toBe('Racer')
    expect(m.customProfiles.map((p) => p.id).sort()).toEqual(['custom-arnav', 'custom-local'])
  })
  it('round-trips through a file and rejects foreign or unsafe content', () => {
    const file = buildBackup(base, { images: false, history: true }, { appVersion: '0.30.0', brandDir: 'Z:/nowhere', history: [{ id: 'a', startedAt: 1, endedAt: 2, summary: {} } as never] })
    const back = parseBackup(JSON.stringify(file))
    expect(summarize(back)).toMatchObject({ appVersion: '0.30.0', sessions: 1, images: 0 })
    expect(() => parseBackup('{"hello":1}')).toThrow(/not an Arnav Xbox Streaming setup/)
    expect(() => parseBackup(JSON.stringify({ ...file, formatVersion: 2 }))).toThrow(/newer version/)
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
    expect(validImage('console-series-x.png', png)).toBe(true)
    expect(validImage('console-series-x.webp', png)).toBe(false)
    expect(validImage('logo-account.svg', Buffer.from('<svg onload="x()"></svg>'))).toBe(false)
    expect(validImage('logo-account.svg', Buffer.from('<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>'))).toBe(true)
    const withImages = parseBackup(JSON.stringify({ ...file, images: [{ name: '../evil.png', base64: png.toString('base64') }, { name: 'controller.png', base64: png.toString('base64') }] }))
    expect(withImages.images?.map((i) => i.name)).toEqual(['controller.png'])
  })
})

describe('privacy redaction in service addresses', () => {
  it('removes Xbox user IDs and console IDs from logged URLs', () => {
    const line = 'GET titlehub.xboxlive.com/users/xuid(2535417658439558)/titles/titlehistory -> 200; xccs lists/installedApps?deviceId=F4000EF5F20A1653'
    const out = redactString(line)
    expect(out).not.toContain('2535417658439558')
    expect(out).not.toContain('F4000EF5F20A1653')
    expect(out).toContain('xuid([redacted])')
  })
})

it('keeps learned sharpness per game within bounds', () => {
  const s = validateSettings({ autoSharpness: { on: false, games: { '1234': { name: 'Racer', value: 3, sessions: 2 }, bad: { name: 'x', value: 0.3 }, '99': { value: 0.2 } } } })
  expect(s.autoSharpness).toEqual({ on: false, games: { '1234': { name: 'Racer', value: 1, sessions: 2 } } })
  expect(sanitizeSettings({}).autoSharpness).toEqual({ on: true, games: {} })
})

it('pins everything the app decides itself, and keeps real preferences', () => {
  const s = sanitizeSettings({
    activeProfileId: 'cinematic',
    replayBuffer: false,
    gameNetworkMode: false,
    autoReconnect: false,
    gpuPreference: 'low-power',
    network: { forceRelay: true, iceServers: [{ urls: 'turn:relay.example.org:3478', username: 'u', credential: 'p' }] },
    display: { overlayLevel: 'engineering', startFullscreen: false },
    audio: { outputDeviceId: 'headset', volume: 0.4, nightMode: true },
    controller: { leftStickDeadzone: 0.4, vibration: false, mouse: { sensitivity: 2.5, invertY: true, curve: 1.8 } },
    friendAlerts: 'all',
    keepRunning: true,
    startWithWindows: true,
    autoSharpness: { on: false, games: { '1000': { name: 'Racer', value: 0.4, sessions: 2 } } }
  })
  expect(s).toMatchObject({ activeProfileId: 'auto', replayBuffer: true, gameNetworkMode: true, autoReconnect: true, gpuPreference: 'high-performance', keepRunning: true })
  expect(s.network).toEqual(DEFAULT_SETTINGS.network)
  expect(s.display).toMatchObject({ overlayLevel: 'off', startFullscreen: true })
  expect(s.audio).toMatchObject({ outputDeviceId: '', volume: 0.4, nightMode: true })
  expect(s.controller).toMatchObject({ leftStickDeadzone: 0.1, vibration: false, mouse: { sensitivity: 2.5, invertY: true, curve: 0.85 } })
  expect(s).toMatchObject({ friendAlerts: 'all', startWithWindows: true })
  expect(s.autoSharpness).toEqual({ on: true, games: { '1000': { name: 'Racer', value: 0.4, sessions: 2 } } })
})

it('chooses the stream settings automatically from the last session', async () => {
  const { autoProfile } = await import('../src/shared/profiles')
  const home = autoProfile({ candidateType: 'host', medianRttMs: 2 })
  expect(home).toMatchObject({ id: 'auto', settings: { resolution: '1080p-hq', adaptiveJitter: true, renderMode: 'enhanced' } })
  const away = autoProfile({ candidateType: 'relay', medianRttMs: 20 })
  expect(away.settings).toMatchObject({ resolution: '1080p', jitterBufferCeilingMs: 80, conservativeAdaptation: true })
  expect(autoProfile({ candidateType: 'host', medianRttMs: 95 }).settings.resolution).toBe('1080p')
  expect(autoProfile(null).settings.resolution).toBe('1080p')
})

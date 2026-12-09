import type { ControllerSettings, GameSetup, KbmLayout, KbmMode, MouseInput, Settings, StreamProfile } from './types'
import { sanitizeProfileSettings } from './profiles'

export const SETTINGS_SCHEMA_VERSION = 1

/** Xbox button -> index in the W3C "standard" gamepad mapping. */
export const DEFAULT_BUTTON_MAP: Record<string, number> = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LeftShoulder: 4,
  RightShoulder: 5,
  LeftTrigger: 6,
  RightTrigger: 7,
  View: 8,
  Menu: 9,
  LeftThumb: 10,
  RightThumb: 11,
  DPadUp: 12,
  DPadDown: 13,
  DPadLeft: 14,
  DPadRight: 15,
  Nexus: 16
}

export const XBOX_BUTTONS = Object.keys(DEFAULT_BUTTON_MAP)

/**
 * KeyboardEvent.code -> virtual controller control, following common PC-game conventions.
 * Several keys may drive the same control. Esc is reserved for releasing the mouse.
 */
export const DEFAULT_KEY_MAP: Record<string, string> = {
  KeyW: 'LeftStickUp',
  KeyS: 'LeftStickDown',
  KeyA: 'LeftStickLeft',
  KeyD: 'LeftStickRight',
  Space: 'A',
  Enter: 'A',
  ControlLeft: 'B',
  KeyC: 'B',
  Backspace: 'B',
  KeyE: 'X',
  KeyR: 'X',
  KeyF: 'Y',
  KeyQ: 'LeftShoulder',
  KeyG: 'RightShoulder',
  ShiftLeft: 'LeftThumb',
  KeyV: 'RightThumb',
  AltLeft: 'WalkModifier',
  Tab: 'View',
  KeyM: 'View',
  KeyP: 'Menu',
  Digit1: 'DPadUp',
  Digit2: 'DPadRight',
  Digit3: 'DPadDown',
  Digit4: 'DPadLeft',
  ArrowUp: 'DPadUp',
  ArrowDown: 'DPadDown',
  ArrowLeft: 'DPadLeft',
  ArrowRight: 'DPadRight',
  Home: 'Nexus'
}

export const KEY_TARGETS = [
  ...XBOX_BUTTONS,
  'LeftStickUp',
  'LeftStickDown',
  'LeftStickLeft',
  'LeftStickRight',
  'RightStickUp',
  'RightStickDown',
  'RightStickLeft',
  'RightStickRight',
  'WalkModifier'
]

export const MOUSE_INPUTS: MouseInput[] = ['Left', 'Right', 'Middle', 'Back', 'Forward', 'WheelUp', 'WheelDown']

export const KBM_LAYOUTS: { id: KbmLayout; name: string; summary: string }[] = [
  { id: 'foot', name: 'On foot', summary: 'Move with WASD, aim with the mouse. For walking, shooting and most games.' },
  { id: 'driving', name: 'Driving', summary: 'W accelerates (RT), S brakes or reverses (LT), A/D steer, Space is the handbrake (RB).' },
  { id: 'menus', name: 'Menus', summary: 'WASD and arrows move the selection, Space/Enter selects, Backspace goes back.' }
]

/** Keys that change meaning in a layout; everything else comes from the main key map. */
export const KBM_LAYOUT_OVERRIDES: Record<KbmLayout, Record<string, string>> = {
  foot: {},
  driving: { KeyW: 'RightTrigger', KeyS: 'LeftTrigger', Space: 'RightShoulder', ShiftLeft: 'LeftThumb' },
  menus: { KeyW: 'DPadUp', KeyS: 'DPadDown', KeyA: 'DPadLeft', KeyD: 'DPadRight', Space: 'A', Enter: 'A', Backspace: 'B', KeyQ: 'LeftShoulder', KeyE: 'RightShoulder' }
}

/** Effective key map for a layout. */
export function layoutKeyMap(keyMap: Record<string, string>, layout: KbmLayout): Record<string, string> {
  return { ...keyMap, ...KBM_LAYOUT_OVERRIDES[layout] }
}

export const DEFAULT_MOUSE_MAP: Record<MouseInput, string> = {
  Left: 'RightTrigger',
  Right: 'LeftTrigger',
  Middle: 'RightThumb',
  Back: 'LeftShoulder',
  Forward: 'RightShoulder',
  WheelUp: 'DPadUp',
  WheelDown: 'DPadDown'
}

/** Controls a mouse button or wheel may drive ('' = unassigned). */
export const MOUSE_TARGETS = ['', ...XBOX_BUTTONS]

export const DEFAULT_CONTROLLER: ControllerSettings = {
  leftStickDeadzone: 0.1,
  rightStickDeadzone: 0.1,
  leftTriggerDeadzone: 0.02,
  rightTriggerDeadzone: 0.02,
  vibration: true,
  vibrationIntensity: 1,
  triggerRumble: true,
  buttonMap: { ...DEFAULT_BUTTON_MAP },
  guideChordMs: 800,
  kbmMode: 'auto',
  kbmLayout: 'foot',
  layoutSwitchKey: 'CapsLock',
  mouse: { sensitivity: 1, yRatio: 0.8, invertY: false, antiDeadzone: 0.18, curve: 0.85, smoothingMs: 10 },
  mouseMap: { ...DEFAULT_MOUSE_MAP },
  keyMap: { ...DEFAULT_KEY_MAP }
}

export const DEFAULT_SETTINGS: Settings = {
  schemaVersion: SETTINGS_SCHEMA_VERSION,
  onboardingComplete: false,
  lastSeenVersion: '',
  activeProfileId: 'balanced',
  customProfiles: [],
  lastConsoleId: null,
  favoriteConsoleId: null,
  locale: 'en-US',
  controller: DEFAULT_CONTROLLER,
  audio: { outputDeviceId: '', volume: 1, muted: false, microphone: false, inputDeviceId: '', nightMode: false },
  network: { preferIPv6: false, iceServers: [], forceRelay: false, disableMdnsHostObfuscation: true },
  display: {
    startFullscreen: true,
    launchFullscreen: false,
    gameTheme: true,
    accent: 'xbox',
    overlayLevel: 'minimal',
    overlayPosition: { x: 16, y: 16 },
    overlayScale: 1,
    overlayOpacity: 0.85,
    hideToolbarAfterMs: 2500
  },
  gpuPreference: 'high-performance',
  reducedMotion: 'system',
  uiScale: 1,
  uiSounds: true,
  friendAlerts: 'favorites',
  keepRunning: false,
  tips: { show: true, dismissed: [] },
  startWithWindows: false,
  replayBuffer: false,
  gameNetworkMode: true,
  perGame: {},
  networkProfiles: {},
  autoReconnect: true,
  retryLowStart: true,
  autoSharpness: { on: true, games: {} },
  companion: { on: false },
  maxReconnectAttempts: 5,
  autoCheckUpdates: true,
  telemetryOptIn: false,
  experimental: { microphone: false, h264Level42: true }
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v: unknown, lo: number, hi: number, d: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
const str = (v: unknown, d: string, max = 256) => (typeof v === 'string' ? v.slice(0, max) : d)
const pick = <T extends string>(v: unknown, values: readonly T[], d: T): T =>
  typeof v === 'string' && (values as readonly string[]).includes(v) ? (v as T) : d

function sanitizeMap<T extends string | number>(raw: unknown, defaults: Record<string, T>, valid: (v: unknown) => boolean): Record<string, T> {
  if (!isObj(raw)) return { ...defaults }
  const out: Record<string, T> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k === 'string' && k.length < 40 && valid(v)) out[k] = v as T
  }
  return out
}

function pickMouseMap(raw: unknown): Partial<Record<MouseInput, string>> {
  if (!isObj(raw)) return {}
  const out: Partial<Record<MouseInput, string>> = {}
  for (const k of MOUSE_INPUTS) if (typeof raw[k] === 'string' && MOUSE_TARGETS.includes(raw[k] as string)) out[k] = raw[k] as string
  return out
}

/**
 * Merges untrusted persisted settings with defaults, clamping every value to its valid range.
 * Unknown keys are dropped. Never throws.
 */
/**
 * The app decides these itself; they have no setting any more. Whatever an older version (or an
 * imported setup) saved, they are pinned to the automatic value. Real preferences (notifications,
 * startup, vibration, mouse sensitivity and invert, key and button maps, volume, night mode, the
 * phone companion) are kept.
 */
export function withAutomatic(s: Settings): Settings {
  const d = DEFAULT_SETTINGS
  const dc = DEFAULT_CONTROLLER
  return {
    ...s,
    activeProfileId: 'auto',
    controller: {
      ...s.controller,
      leftStickDeadzone: dc.leftStickDeadzone,
      rightStickDeadzone: dc.rightStickDeadzone,
      leftTriggerDeadzone: dc.leftTriggerDeadzone,
      rightTriggerDeadzone: dc.rightTriggerDeadzone,
      vibrationIntensity: 1,
      triggerRumble: true,
      guideChordMs: dc.guideChordMs,
      kbmMode: 'auto',
      mouse: { ...s.controller.mouse, yRatio: dc.mouse.yRatio, antiDeadzone: dc.mouse.antiDeadzone, curve: dc.mouse.curve, smoothingMs: dc.mouse.smoothingMs }
    },
    audio: { ...s.audio, outputDeviceId: '', microphone: false, inputDeviceId: '' },
    network: { ...d.network },
    display: { ...s.display, startFullscreen: true, gameTheme: true, overlayLevel: 'off', overlayScale: 1, overlayOpacity: d.display.overlayOpacity, hideToolbarAfterMs: 2200 },
    gpuPreference: 'high-performance',
    reducedMotion: 'system',
    tips: { show: false, dismissed: s.tips.dismissed },
    keepRunning: s.startWithWindows,
    replayBuffer: true,
    gameNetworkMode: true,
    networkProfiles: {},
    autoReconnect: true,
    retryLowStart: true,
    autoSharpness: { on: true, games: s.autoSharpness.games },
    maxReconnectAttempts: d.maxReconnectAttempts,
    autoCheckUpdates: true,
    experimental: { microphone: false, h264Level42: true }
  }
}

export function sanitizeSettings(raw: unknown): Settings {
  return withAutomatic(validateSettings(raw))
}

/** Validation only (types, ranges, safe values), without pinning the automatic values. Exported for tests and imports. */
export function validateSettings(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS
  const r = isObj(raw) ? raw : {}
  const c = isObj(r.controller) ? r.controller : {}
  const m = isObj(c.mouse) ? c.mouse : {}
  const a = isObj(r.audio) ? r.audio : {}
  const n = isObj(r.network) ? r.network : {}
  const disp = isObj(r.display) ? r.display : {}
  const pos = isObj(disp.overlayPosition) ? disp.overlayPosition : {}
  const exp = isObj(r.experimental) ? r.experimental : {}

  const customProfiles: StreamProfile[] = Array.isArray(r.customProfiles)
    ? r.customProfiles
        .filter(isObj)
        .filter((p) => typeof p.id === 'string' && p.id.startsWith('custom-'))
        .slice(0, 50)
        .map((p) => ({
          id: String(p.id).slice(0, 64),
          name: str(p.name, 'Custom', 48),
          description: str(p.description, '', 200),
          builtIn: false,
          settings: sanitizeProfileSettings(p.settings)
        }))
    : []

  const iceServers = Array.isArray(n.iceServers)
    ? n.iceServers
        .filter(isObj)
        .filter((s) => typeof s.urls === 'string' && /^(stun|turn|turns):/i.test(s.urls))
        .slice(0, 4)
        .map((s) => ({
          urls: String(s.urls).slice(0, 256),
          ...(typeof s.username === 'string' ? { username: s.username.slice(0, 128) } : {}),
          ...(typeof s.credential === 'string' ? { credential: s.credential.slice(0, 256) } : {})
        }))
    : []

  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    onboardingComplete: bool(r.onboardingComplete, d.onboardingComplete),
    lastSeenVersion: str(r.lastSeenVersion, '', 32),
    activeProfileId: str(r.activeProfileId, d.activeProfileId, 64),
    customProfiles,
    lastConsoleId: typeof r.lastConsoleId === 'string' ? r.lastConsoleId.slice(0, 64) : null,
    favoriteConsoleId: typeof r.favoriteConsoleId === 'string' ? r.favoriteConsoleId.slice(0, 64) : null,
    locale: /^[a-z]{2}-[A-Z]{2}$/.test(String(r.locale)) ? String(r.locale) : d.locale,
    controller: {
      leftStickDeadzone: num(c.leftStickDeadzone, 0, 0.5, d.controller.leftStickDeadzone),
      rightStickDeadzone: num(c.rightStickDeadzone, 0, 0.5, d.controller.rightStickDeadzone),
      leftTriggerDeadzone: num(c.leftTriggerDeadzone, 0, 0.5, d.controller.leftTriggerDeadzone),
      rightTriggerDeadzone: num(c.rightTriggerDeadzone, 0, 0.5, d.controller.rightTriggerDeadzone),
      vibration: bool(c.vibration, d.controller.vibration),
      vibrationIntensity: num(c.vibrationIntensity, 0, 1, d.controller.vibrationIntensity),
      triggerRumble: bool(c.triggerRumble, d.controller.triggerRumble),
      buttonMap: { ...DEFAULT_BUTTON_MAP, ...sanitizeMap<number>(c.buttonMap, DEFAULT_BUTTON_MAP, (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 32) },
      guideChordMs: num(c.guideChordMs, 0, 3000, d.controller.guideChordMs),
      // Settings from 0.1/0.2 stored a boolean `keyboardMouse` and a single `mouseSensitivity`.
      kbmMode: pick<KbmMode>(c.kbmMode, ['off', 'auto', 'on'] as const, c.keyboardMouse === true ? 'on' : d.controller.kbmMode),
      kbmLayout: pick<KbmLayout>(c.kbmLayout, ['foot', 'driving', 'menus'] as const, d.controller.kbmLayout),
      layoutSwitchKey: typeof c.layoutSwitchKey === 'string' && /^[A-Za-z0-9]{0,24}$/.test(c.layoutSwitchKey) ? c.layoutSwitchKey : d.controller.layoutSwitchKey,
      mouse: {
        sensitivity: num(m.sensitivity ?? c.mouseSensitivity, 0.1, 5, d.controller.mouse.sensitivity),
        yRatio: num(m.yRatio, 0.3, 2, d.controller.mouse.yRatio),
        invertY: bool(m.invertY, d.controller.mouse.invertY),
        antiDeadzone: num(m.antiDeadzone, 0, 0.5, d.controller.mouse.antiDeadzone),
        curve: num(m.curve, 0.4, 2, d.controller.mouse.curve),
        smoothingMs: num(m.smoothingMs, 2, 40, d.controller.mouse.smoothingMs)
      },
      mouseMap: { ...DEFAULT_MOUSE_MAP, ...pickMouseMap(c.mouseMap) },
      keyMap: sanitizeMap<string>(c.keyMap, DEFAULT_KEY_MAP, (v) => typeof v === 'string' && KEY_TARGETS.includes(v))
    },
    audio: {
      outputDeviceId: str(a.outputDeviceId, '', 512),
      volume: num(a.volume, 0, 1, d.audio.volume),
      muted: bool(a.muted, false),
      microphone: bool(a.microphone, false),
      inputDeviceId: str(a.inputDeviceId, '', 512),
      nightMode: bool(a.nightMode, false)
    },
    network: {
      preferIPv6: bool(n.preferIPv6, d.network.preferIPv6),
      iceServers,
      forceRelay: bool(n.forceRelay, false) && iceServers.some((s) => /^turns?:/i.test(s.urls)),
      disableMdnsHostObfuscation: bool(n.disableMdnsHostObfuscation, d.network.disableMdnsHostObfuscation)
    },
    display: {
      startFullscreen: bool(disp.startFullscreen, d.display.startFullscreen),
      launchFullscreen: bool(disp.launchFullscreen, false),
      gameTheme: bool(disp.gameTheme, true),
      accent: pick(disp.accent, ['xbox', 'profile'] as const, 'xbox'),
      overlayLevel: pick(disp.overlayLevel, ['off', 'minimal', 'detailed', 'engineering'] as const, d.display.overlayLevel),
      overlayPosition: { x: num(pos.x, 0, 10000, 16), y: num(pos.y, 0, 10000, 16) },
      overlayScale: num(disp.overlayScale, 0.6, 2, 1),
      overlayOpacity: num(disp.overlayOpacity, 0.2, 1, d.display.overlayOpacity),
      hideToolbarAfterMs: num(disp.hideToolbarAfterMs, 800, 20000, d.display.hideToolbarAfterMs)
    },
    gpuPreference: pick(r.gpuPreference, ['high-performance', 'low-power', 'system'] as const, d.gpuPreference),
    reducedMotion: pick(r.reducedMotion, ['system', 'on', 'off'] as const, d.reducedMotion),
    uiScale: Math.round(num(r.uiScale, 0.8, 1.5, 1) * 20) / 20,
    uiSounds: bool(r.uiSounds, d.uiSounds),
    friendAlerts: pick(r.friendAlerts, ['off', 'favorites', 'all'] as const, d.friendAlerts),
    keepRunning: bool(r.keepRunning, false),
    tips: {
      show: bool((r.tips as { show?: unknown } | undefined)?.show, true),
      dismissed: Array.isArray((r.tips as { dismissed?: unknown } | undefined)?.dismissed) ? ((r.tips as { dismissed: unknown[] }).dismissed.filter((x) => typeof x === 'string' && x.length < 40) as string[]).slice(0, 50) : []
    },
    startWithWindows: bool(r.keepRunning, false) && bool(r.startWithWindows, false),
    replayBuffer: bool(r.replayBuffer, false),
    gameNetworkMode: bool(r.gameNetworkMode, true),
    perGame: sanitizePerGame(r.perGame),
    networkProfiles: sanitizeNetworkProfiles(r.networkProfiles),
    autoReconnect: bool(r.autoReconnect, d.autoReconnect),
    retryLowStart: bool(r.retryLowStart, d.retryLowStart),
    autoSharpness: sanitizeAutoSharpness(r.autoSharpness),
    companion: { on: isObj(r.companion) ? bool(r.companion.on, false) : false },
    maxReconnectAttempts: Math.round(num(r.maxReconnectAttempts, 0, 20, d.maxReconnectAttempts)),
    autoCheckUpdates: bool(r.autoCheckUpdates, d.autoCheckUpdates),
    telemetryOptIn: bool(r.telemetryOptIn, false),
    experimental: { microphone: bool(exp.microphone, false), h264Level42: bool(exp.h264Level42, true) }
  }
}

/** Keeps at most 200 per-game setups with valid title IDs, names, profile IDs and layouts. */
export function sanitizePerGame(v: unknown): Record<string, GameSetup> {
  const out: Record<string, GameSetup> = {}
  if (!isObj(v)) return out
  for (const [id, raw] of Object.entries(v).slice(0, 200)) {
    if (!/^\d{1,12}$/.test(id) || !isObj(raw) || typeof raw.name !== 'string') continue
    const setup: GameSetup = { name: raw.name.slice(0, 120) }
    if (typeof raw.profileId === 'string' && raw.profileId.length <= 64) setup.profileId = raw.profileId
    if (raw.kbmLayout === 'foot' || raw.kbmLayout === 'driving' || raw.kbmLayout === 'menus') setup.kbmLayout = raw.kbmLayout
    out[id] = setup
  }
  return out
}

export function sanitizeAutoSharpness(v: unknown): Settings['autoSharpness'] {
  const out: Settings['autoSharpness'] = { on: true, games: {} }
  if (!isObj(v)) return out
  out.on = bool(v.on, true)
  if (isObj(v.games))
    for (const [id, raw] of Object.entries(v.games).slice(0, 300)) {
      if (!/^\d{1,12}$/.test(id) || !isObj(raw) || typeof raw.name !== 'string' || typeof raw.value !== 'number') continue
      out.games[id] = { name: raw.name.slice(0, 120), value: num(raw.value, 0, 1, 0.3), sessions: Math.round(num(raw.sessions, 1, 1000, 1)) }
    }
  return out
}

/** Network → profile map: keys are 'ethernet' or a hashed Wi-Fi name (never the name itself). */
export function sanitizeNetworkProfiles(v: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!isObj(v)) return out
  for (const [k, id] of Object.entries(v).slice(0, 50)) {
    if (/^(ethernet|wifi:[0-9a-f]{16})$/.test(k) && typeof id === 'string' && id.length > 0 && id.length <= 64) out[k] = id
  }
  return out
}

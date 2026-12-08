import { layoutKeyMap } from '../../shared/settings'
import type { ControllerSettings, KbmLayout, MouseInput, MouseLookSettings } from '../../shared/types'
import { ButtonBit, type GamepadState, type XboxButton } from '../protocol/inputPacket'

export interface RawButton {
  pressed: boolean
  value: number
}
export interface RawGamepad {
  buttons: readonly RawButton[]
  axes: readonly number[]
}

/** Scaled radial deadzone: removes stick drift without creating a "dead cross" on the axes. */
export function radialDeadzone(x: number, y: number, dz: number): [number, number] {
  const mag = Math.hypot(x, y)
  if (!Number.isFinite(mag) || mag <= dz || mag === 0) return [0, 0]
  const scaled = Math.min(1, (mag - dz) / (1 - dz))
  return [(x / mag) * scaled, (y / mag) * scaled]
}

export function triggerDeadzone(v: number, dz: number): number {
  if (!(v > dz)) return 0
  return Math.min(1, (v - dz) / (1 - dz))
}

const btn = (g: RawGamepad, i: number | undefined): RawButton | undefined => (i === undefined ? undefined : g.buttons[i])

/**
 * Converts a W3C "standard"-mapping gamepad (Xbox, DualSense, DualShock 4 and most HID pads in
 * Chromium) into the Xbox controller state sent to the console, applying the user's remapping and
 * deadzones. Y axes are inverted so that +1 means "up" as the console expects.
 */
export function mapStandardGamepad(g: RawGamepad, index: number, cfg: ControllerSettings): GamepadState {
  let buttons = 0
  for (const [name, bit] of Object.entries(ButtonBit) as [XboxButton, number][]) {
    const b = btn(g, cfg.buttonMap[name])
    if (b?.pressed) buttons |= bit
  }
  const [lx, ly] = radialDeadzone(g.axes[0] ?? 0, -(g.axes[1] ?? 0), cfg.leftStickDeadzone)
  const [rx, ry] = radialDeadzone(g.axes[2] ?? 0, -(g.axes[3] ?? 0), cfg.rightStickDeadzone)
  const lt = triggerDeadzone(btn(g, cfg.buttonMap.LeftTrigger)?.value ?? 0, cfg.leftTriggerDeadzone)
  const rt = triggerDeadzone(btn(g, cfg.buttonMap.RightTrigger)?.value ?? 0, cfg.rightTriggerDeadzone)
  return { index, buttons, lx, ly, rx, ry, lt, rt }
}

/** Tracks the View+Menu hold that substitutes for the Xbox button (XInput does not expose Guide). */
export class GuideChord {
  private since: number | null = null
  private active = false

  constructor(private holdMs: number) {}

  apply(state: GamepadState, now: number): GamepadState {
    if (this.holdMs <= 0) return state
    const both = (state.buttons & ButtonBit.View) !== 0 && (state.buttons & ButtonBit.Menu) !== 0
    if (!both) {
      this.since = null
      this.active = false
      return state
    }
    if (this.since === null) this.since = now
    if (!this.active && now - this.since >= this.holdMs) this.active = true
    if (!this.active) return state
    return { ...state, buttons: (state.buttons & ~(ButtonBit.View | ButtonBit.Menu)) | ButtonBit.Nexus }
  }
}

export function sameState(a: GamepadState | undefined, b: GamepadState): boolean {
  if (!a) return false
  const eps = 1 / 4096
  return (
    a.buttons === b.buttons &&
    Math.abs(a.lx - b.lx) < eps &&
    Math.abs(a.ly - b.ly) < eps &&
    Math.abs(a.rx - b.rx) < eps &&
    Math.abs(a.ry - b.ry) < eps &&
    Math.abs(a.lt - b.lt) < eps &&
    Math.abs(a.rt - b.rt) < eps
  )
}

/** Merges two controller states driving the same virtual pad (e.g. a gamepad plus keyboard/mouse). */
export function mergeStates(a: GamepadState, b: GamepadState): GamepadState {
  const pick = (x: number, y: number) => (Math.abs(x) >= Math.abs(y) ? x : y)
  return {
    index: a.index,
    buttons: a.buttons | b.buttons,
    lx: pick(a.lx, b.lx),
    ly: pick(a.ly, b.ly),
    rx: pick(a.rx, b.rx),
    ry: pick(a.ry, b.ry),
    lt: Math.max(a.lt, b.lt),
    rt: Math.max(a.rt, b.rt)
  }
}

/** Full stick deflection at this mouse speed (counts per ms) with sensitivity 1. ~1500 counts/s. */
export const MOUSE_FULL_SPEED = 1.5

/**
 * Converts mouse velocity to right-stick deflection (one axis pair).
 * velocity -> scale by sensitivity -> response curve -> anti-deadzone -> clamp to the unit circle.
 * Exported for tests and the settings preview.
 */
export function mouseToStick(vx: number, vy: number, m: MouseLookSettings): [number, number] {
  const sx = vx * m.sensitivity
  const sy = vy * m.sensitivity * m.yRatio * (m.invertY ? -1 : 1)
  const speed = Math.hypot(sx, sy)
  if (speed < 0.004) return [0, 0] // sub-pixel noise
  const lin = Math.min(1, speed / MOUSE_FULL_SPEED)
  const shaped = Math.pow(lin, m.curve)
  const mag = Math.min(1, m.antiDeadzone + (1 - m.antiDeadzone) * shaped)
  // Screen Y grows downward; stick +Y is up.
  return [(sx / speed) * mag, (-sy / speed) * mag]
}

const MOUSE_BUTTON_NAMES: Record<number, MouseInput> = { 0: 'Left', 1: 'Middle', 2: 'Right', 3: 'Back', 4: 'Forward' }
const WHEEL_PULSE_MS = 90

/**
 * Keyboard and mouse -> virtual Xbox controller (what the console and every game understand).
 *
 * Mouse look: raw deltas are accumulated between polls, converted to a velocity, smoothed with a
 * time-based exponential filter and mapped to right-stick deflection with a response curve and an
 * anti-deadzone. The stick returns to centre within a few milliseconds of the mouse stopping.
 */
export class KeyboardMouseMapper {
  private keys = new Set<string>()
  private mouseInputs = new Set<MouseInput>()
  private wheelUntil: Partial<Record<MouseInput, number>> = {}
  private accX = 0
  private accY = 0
  private vx = 0
  private vy = 0
  private lastSample = -1
  private lastMotion = -Infinity

  private layout: KbmLayout
  private map: Record<string, string>

  constructor(private cfg: ControllerSettings) {
    this.layout = cfg.kbmLayout ?? 'foot'
    this.map = layoutKeyMap(cfg.keyMap, this.layout)
  }

  getLayout(): KbmLayout {
    return this.layout
  }

  /** Switches layout; held keys are released so nothing stays pressed under its old meaning. */
  setLayout(layout: KbmLayout): void {
    this.layout = layout
    this.map = layoutKeyMap(this.cfg.keyMap, layout)
    this.keys.clear()
  }

  setConfig(cfg: ControllerSettings): void {
    this.cfg = cfg
    this.map = layoutKeyMap(cfg.keyMap, this.layout)
  }

  keyDown(code: string): boolean {
    if (!(code in this.map)) return false
    this.keys.add(code)
    return true
  }

  keyUp(code: string): boolean {
    if (!(code in this.map)) return false
    this.keys.delete(code)
    return true
  }

  mouseDown(button: number): void {
    const name = MOUSE_BUTTON_NAMES[button]
    if (name) this.mouseInputs.add(name)
  }

  mouseUp(button: number): void {
    const name = MOUSE_BUTTON_NAMES[button]
    if (name) this.mouseInputs.delete(name)
  }

  /** Wheel ticks become short presses of the mapped control. */
  wheel(deltaY: number, now: number): void {
    if (deltaY === 0) return
    this.wheelUntil[deltaY < 0 ? 'WheelUp' : 'WheelDown'] = now + WHEEL_PULSE_MS
  }

  /** Raw relative motion (pointer-locked movementX/Y). Accumulated until the next sample. */
  mouseMove(dx: number, dy: number, now: number): void {
    this.accX += dx
    this.accY += dy
    this.lastMotion = now
  }

  /** Releases everything (focus loss, disconnect) so no input can get stuck. */
  reset(): void {
    this.keys.clear()
    this.mouseInputs.clear()
    this.wheelUntil = {}
    this.accX = this.accY = this.vx = this.vy = 0
  }

  private sampleMouse(now: number): [number, number] {
    if (this.lastSample < 0) {
      this.lastSample = now
      this.accX = this.accY = 0
      return [0, 0]
    }
    const dt = Math.max(0.5, now - this.lastSample)
    this.lastSample = now
    const instX = this.accX / dt
    const instY = this.accY / dt
    this.accX = this.accY = 0
    const alpha = 1 - Math.exp(-dt / Math.max(1, this.cfg.mouse.smoothingMs))
    this.vx += (instX - this.vx) * alpha
    this.vy += (instY - this.vy) * alpha
    // Hard stop shortly after motion ends so the camera never drifts.
    if (now - this.lastMotion > this.cfg.mouse.smoothingMs * 3 + 12) this.vx = this.vy = 0
    return mouseToStick(this.vx, this.vy, this.cfg.mouse)
  }

  private active(target: string, now: number): boolean {
    for (const code of this.keys) if (this.map[code] === target) return true
    for (const input of this.mouseInputs) if (this.cfg.mouseMap[input] === target) return true
    for (const w of ['WheelUp', 'WheelDown'] as const) if ((this.wheelUntil[w] ?? 0) > now && this.cfg.mouseMap[w] === target) return true
    return false
  }

  state(index: number, now: number): GamepadState {
    let buttons = 0
    for (const name of Object.keys(ButtonBit) as XboxButton[]) if (this.active(name, now)) buttons |= ButtonBit[name]
    let lx = 0
    let ly = 0
    let rxK = 0
    let ryK = 0
    for (const code of this.keys) {
      const t = this.map[code]
      if (t === 'LeftStickUp') ly += 1
      else if (t === 'LeftStickDown') ly -= 1
      else if (t === 'LeftStickLeft') lx -= 1
      else if (t === 'LeftStickRight') lx += 1
      else if (t === 'RightStickUp') ryK += 1
      else if (t === 'RightStickDown') ryK -= 1
      else if (t === 'RightStickLeft') rxK -= 1
      else if (t === 'RightStickRight') rxK += 1
    }
    const mag = Math.hypot(lx, ly)
    if (mag > 1) {
      lx /= mag
      ly /= mag
    }
    if (this.active('WalkModifier', now)) {
      lx *= 0.45
      ly *= 0.45
    }
    const [mx, my] = this.sampleMouse(now)
    return {
      index,
      buttons,
      lx,
      ly,
      rx: rxK !== 0 ? Math.sign(rxK) : mx,
      ry: ryK !== 0 ? Math.sign(ryK) : my,
      lt: this.active('LeftTrigger', now) ? 1 : 0,
      rt: this.active('RightTrigger', now) ? 1 : 0
    }
  }
}

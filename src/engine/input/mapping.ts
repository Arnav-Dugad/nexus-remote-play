import type { ControllerSettings } from '../../shared/types'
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

/**
 * Keyboard and mouse -> virtual Xbox controller. Mouse motion drives the right stick with a short
 * decay so camera movement stops when the mouse stops. Left/right click map to RT/LT.
 */
export class KeyboardMouseMapper {
  private keys = new Set<string>()
  private mouseButtons = 0
  private rsX = 0
  private rsY = 0
  private lastMove = 0

  constructor(private cfg: ControllerSettings) {}

  setConfig(cfg: ControllerSettings): void {
    this.cfg = cfg
  }

  keyDown(code: string): boolean {
    if (!(code in this.cfg.keyMap)) return false
    this.keys.add(code)
    return true
  }

  keyUp(code: string): boolean {
    if (!(code in this.cfg.keyMap)) return false
    this.keys.delete(code)
    return true
  }

  mouseDown(button: number): void {
    this.mouseButtons |= 1 << button
  }

  mouseUp(button: number): void {
    this.mouseButtons &= ~(1 << button)
  }

  mouseMove(dx: number, dy: number, now: number): void {
    const k = 0.045 * this.cfg.mouseSensitivity
    this.rsX = Math.max(-1, Math.min(1, dx * k))
    this.rsY = Math.max(-1, Math.min(1, -dy * k))
    this.lastMove = now
  }

  /** Releases everything (focus loss, disconnect) so no input can get stuck. */
  reset(): void {
    this.keys.clear()
    this.mouseButtons = 0
    this.rsX = 0
    this.rsY = 0
  }

  state(index: number, now: number): GamepadState {
    let buttons = 0
    let lx = 0
    let ly = 0
    let rxK = 0
    let ryK = 0
    for (const code of this.keys) {
      const t = this.cfg.keyMap[code]
      if (!t) continue
      if (t in ButtonBit) buttons |= ButtonBit[t as XboxButton]
      else if (t === 'LeftStickUp') ly += 1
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
    // Mouse look decays to zero ~40 ms after the last movement event.
    const age = now - this.lastMove
    const decay = age > 40 ? 0 : 1
    const lt = this.keyTrigger('LeftTrigger') || (this.mouseButtons & 0b100) !== 0 ? 1 : 0 // right click
    const rt = this.keyTrigger('RightTrigger') || (this.mouseButtons & 0b1) !== 0 ? 1 : 0 // left click
    if (this.mouseButtons & 0b10) buttons |= ButtonBit.RightThumb // middle click
    return {
      index,
      buttons,
      lx,
      ly,
      rx: rxK !== 0 ? rxK : this.rsX * decay,
      ry: ryK !== 0 ? ryK : this.rsY * decay,
      lt,
      rt
    }
  }

  private keyTrigger(name: string): boolean {
    for (const code of this.keys) if (this.cfg.keyMap[code] === name) return true
    return false
  }
}

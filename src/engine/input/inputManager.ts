import type { ControllerSettings, KbmLayout } from '../../shared/types'
import { neutralGamepad, type GamepadState, type VibrationReport } from '../protocol/inputPacket'
import { GuideChord, KeyboardMouseMapper, mapStandardGamepad, mergeStates, sameState } from './mapping'

export interface ConnectedPad {
  slot: number
  id: string
  name: string
  mapping: string
  vibration: boolean
  triggerRumble: boolean
}

export interface InputManagerEvents {
  onStates(states: GamepadState[]): void
  onPadsChanged(pads: ConnectedPad[]): void
}

/** Friendly controller names from the Gamepad API id string. */
export function controllerName(id: string): string {
  const s = id.toLowerCase()
  if (s.includes('dualsense edge') || (s.includes('054c') && s.includes('0df2'))) return 'DualSense Edge'
  if (s.includes('dualsense') || (s.includes('054c') && s.includes('0ce6'))) return 'DualSense'
  if (s.includes('054c') && (s.includes('05c4') || s.includes('09cc'))) return 'DualShock 4'
  if (s.includes('elite')) return 'Xbox Elite Controller'
  if (s.includes('xbox series') || s.includes('0b12') || s.includes('0b13')) return 'Xbox Series X|S Controller'
  if (s.includes('xbox') || s.includes('xinput') || s.includes('045e')) return 'Xbox Controller'
  return id.replace(/\(.*?\)/g, '').trim() || 'Gamepad'
}

/**
 * Polls the Gamepad API at 250 Hz (independent of display refresh), maps each physical controller to
 * a virtual Xbox controller slot (0-3) and reports state changes immediately, plus a heartbeat
 * every 32 ms so a lost packet can never leave a button held on the console.
 */
export class InputManager {
  private timer: ReturnType<typeof setInterval> | null = null
  private slots = new Map<number, number>() // physical gamepad index -> virtual slot
  private chords = new Map<number, GuideChord>()
  private last = new Map<number, GamepadState>()
  private lastSent = 0
  private kbm: KeyboardMouseMapper
  private kbmActive = false
  private pollIntervals: number[] = []
  private lastPoll = 0
  private enabled = true

  constructor(
    private cfg: ControllerSettings,
    private events: InputManagerEvents
  ) {
    this.kbm = new KeyboardMouseMapper(cfg)
  }

  setConfig(cfg: ControllerSettings): void {
    this.cfg = cfg
    this.kbm.setConfig(cfg)
    this.chords.clear()
  }

  start(): void {
    if (this.timer) return
    window.addEventListener('gamepadconnected', this.onConnect)
    window.addEventListener('gamepaddisconnected', this.onDisconnect)
    window.addEventListener('blur', this.onBlur)
    this.refreshSlots()
    this.timer = setInterval(() => this.poll(), 4)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    window.removeEventListener('gamepadconnected', this.onConnect)
    window.removeEventListener('gamepaddisconnected', this.onDisconnect)
    window.removeEventListener('blur', this.onBlur)
    this.detachKeyboardMouse()
    this.stopAllRumble()
  }

  private captureSuspended = false
  /** While the on-screen controller is open the mouse stays free: clicks never capture it. */
  setCaptureSuspended(on: boolean): void {
    this.captureSuspended = on
    if (on && this.isMouseCaptured()) document.exitPointerLock()
  }

  private virtualButtons = 0
  /** Buttons held on the on-screen controller; merged into controller 1. */
  setVirtualButtons(mask: number): void {
    // Letting go of the last on-screen button must reach the console even with no other input source.
    if (this.virtualButtons && !mask) this.virtualReleased = true
    this.virtualButtons = mask
  }
  private virtualReleased = false

  /** Pauses input forwarding (e.g. while a settings panel has focus) and sends neutral state. */
  setEnabled(on: boolean): void {
    this.enabled = on
    if (!on) this.sendNeutral()
  }

  connectedPads(): ConnectedPad[] {
    const pads: ConnectedPad[] = []
    for (const gp of navigator.getGamepads()) {
      if (!gp) continue
      const slot = this.slots.get(gp.index)
      if (slot === undefined) continue
      const effects = (gp.vibrationActuator as unknown as { effects?: string[] } | null)?.effects ?? []
      pads.push({
        slot,
        id: gp.id,
        name: controllerName(gp.id),
        mapping: gp.mapping || 'non-standard',
        vibration: !!gp.vibrationActuator,
        triggerRumble: effects.includes('trigger-rumble')
      })
    }
    return pads.sort((a, b) => a.slot - b.slot)
  }

  /** Virtual slots that should be announced to the console. Slot 0 always exists (keyboard/mouse or first pad). */
  activeSlots(): number[] {
    const s = new Set<number>([0, ...this.slots.values()])
    return [...s].sort()
  }

  pollStats(): { hz: number; jitterMs: number } {
    const a = this.pollIntervals
    if (a.length < 2) return { hz: 0, jitterMs: 0 }
    const mean = a.reduce((x, y) => x + y, 0) / a.length
    const sd = Math.sqrt(a.reduce((x, y) => x + (y - mean) ** 2, 0) / a.length)
    return { hz: 1000 / mean, jitterMs: sd }
  }

  private onConnect = () => {
    this.refreshSlots()
  }

  private onDisconnect = (e: GamepadEvent) => {
    const slot = this.slots.get(e.gamepad.index)
    this.slots.delete(e.gamepad.index)
    if (slot !== undefined) {
      // Release everything that controller was holding.
      this.last.set(slot, neutralGamepad(slot))
      this.events.onStates([neutralGamepad(slot)])
    }
    this.events.onPadsChanged(this.connectedPads())
    this.emitKbm()
  }

  private onBlur = () => {
    this.kbm.reset()
  }

  private refreshSlots(): void {
    const used = new Set(this.slots.values())
    for (const gp of navigator.getGamepads()) {
      if (!gp || this.slots.has(gp.index)) continue
      let slot = 0
      while (used.has(slot) && slot < 4) slot++
      if (slot >= 4) continue
      used.add(slot)
      this.slots.set(gp.index, slot)
    }
    this.events.onPadsChanged(this.connectedPads())
    this.emitKbm()
  }

  private poll(): void {
    const now = performance.now()
    if (this.lastPoll) {
      this.pollIntervals.push(now - this.lastPoll)
      if (this.pollIntervals.length > 250) this.pollIntervals.shift()
    }
    this.lastPoll = now
    if (!this.enabled) return

    const states = new Map<number, GamepadState>()
    for (const gp of navigator.getGamepads()) {
      if (!gp || !gp.connected) continue
      let slot = this.slots.get(gp.index)
      if (slot === undefined) {
        this.refreshSlots()
        slot = this.slots.get(gp.index)
        if (slot === undefined) continue
      }
      let st = mapStandardGamepad(gp, slot, this.cfg)
      let chord = this.chords.get(slot)
      if (!chord) {
        chord = new GuideChord(this.cfg.guideChordMs)
        this.chords.set(slot, chord)
      }
      st = chord.apply(st, now)
      states.set(slot, states.has(slot) ? mergeStates(states.get(slot)!, st) : st)
    }
    if (this.isKbmActive()) {
      const k = this.kbm.state(0, now)
      states.set(0, states.has(0) ? mergeStates(states.get(0)!, k) : k)
    }
    if (this.virtualReleased) {
      this.virtualReleased = false
      if (!states.has(0)) states.set(0, neutralGamepad(0))
    }
    if (this.virtualButtons) {
      const v: GamepadState = { index: 0, buttons: this.virtualButtons, lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0 }
      states.set(0, states.has(0) ? mergeStates(states.get(0)!, v) : v)
    }

    const changed: GamepadState[] = []
    for (const [slot, st] of states) {
      if (!sameState(this.last.get(slot), st)) changed.push(st)
      this.last.set(slot, st)
    }
    if (changed.length) {
      this.lastSent = now
      this.events.onStates(changed)
    } else if (now - this.lastSent > 32 && states.size) {
      this.lastSent = now
      this.events.onStates([...states.values()])
    }
  }

  /** Neutral state for every slot: used on disconnect, pause and focus loss to prevent stuck inputs. */
  sendNeutral(): void {
    this.kbm.reset()
    const slots = this.activeSlots()
    for (const s of slots) this.last.set(s, neutralGamepad(s))
    this.events.onStates(slots.map((s) => neutralGamepad(s)))
  }

  // ----- keyboard & mouse -----

  private kbmTarget: HTMLElement | null = null
  private kbmListening = false
  onKbmChange: ((s: { active: boolean; captured: boolean }) => void) | null = null
  onLayoutChange: ((layout: KbmLayout) => void) | null = null

  kbmLayout(): KbmLayout {
    return this.kbm.getLayout()
  }

  setKbmLayout(layout: KbmLayout): void {
    this.kbm.setLayout(layout)
    this.onLayoutChange?.(layout)
  }
  onPointerLockError: ((message: string) => void) | null = null

  /** Whether keyboard & mouse currently drive virtual controller slot 0. */
  isKbmActive(): boolean {
    const mode = this.cfg.kbmMode
    return this.kbmListening && (mode === 'on' || (mode === 'auto' && this.slots.size === 0))
  }

  isMouseCaptured(): boolean {
    return !!this.kbmTarget && document.pointerLockElement === this.kbmTarget
  }

  private emitKbm(): void {
    this.onKbmChange?.({ active: this.isKbmActive(), captured: this.isMouseCaptured() })
  }

  /** Starts listening to keyboard and mouse on the stream surface (no-op when the mode is off). */
  attachKeyboardMouse(target: HTMLElement): void {
    if (this.cfg.kbmMode === 'off') return this.detachKeyboardMouse()
    if (this.kbmListening) return
    this.kbmListening = true
    this.kbmActive = true
    this.kbmTarget = target
    window.addEventListener('keydown', this.onKeyDown, true)
    window.addEventListener('keyup', this.onKeyUp, true)
    target.addEventListener('mousedown', this.onMouseDown)
    window.addEventListener('mouseup', this.onMouseUp)
    // pointerrawupdate delivers every raw mouse report (up to the mouse's polling rate) instead of
    // one coalesced event per display frame; fall back to mousemove where unsupported.
    if ('onpointerrawupdate' in (window as object)) window.addEventListener('pointerrawupdate', this.onRawMove as EventListener)
    else window.addEventListener('mousemove', this.onRawMove)
    target.addEventListener('wheel', this.onWheel, { passive: false })
    target.addEventListener('contextmenu', this.prevent)
    document.addEventListener('pointerlockchange', this.onLockChange)
    this.emitKbm()
  }

  detachKeyboardMouse(): void {
    if (!this.kbmListening) return
    this.kbmListening = false
    this.kbmActive = false
    window.removeEventListener('keydown', this.onKeyDown, true)
    window.removeEventListener('keyup', this.onKeyUp, true)
    this.kbmTarget?.removeEventListener('mousedown', this.onMouseDown)
    window.removeEventListener('mouseup', this.onMouseUp)
    window.removeEventListener('pointerrawupdate', this.onRawMove as EventListener)
    window.removeEventListener('mousemove', this.onRawMove)
    this.kbmTarget?.removeEventListener('wheel', this.onWheel)
    this.kbmTarget?.removeEventListener('contextmenu', this.prevent)
    document.removeEventListener('pointerlockchange', this.onLockChange)
    if (document.pointerLockElement) document.exitPointerLock()
    this.kbm.reset()
    this.kbmTarget = null
    this.emitKbm()
  }

  /** Requests mouse capture (must be called from a user gesture). */
  captureMouse(): void {
    if (this.kbmTarget && !this.isMouseCaptured()) void this.lockPointer(this.kbmTarget)
  }

  private prevent = (e: Event) => e.preventDefault()

  private onLockChange = () => {
    if (!this.isMouseCaptured()) this.kbm.reset() // Esc released the mouse: let go of everything
    this.emitKbm()
  }

  /** Function keys stay with the app (shortcuts); everything mapped goes to the game, modifiers included. */
  private onKeyDown = (e: KeyboardEvent) => {
    if (!this.isKbmActive() || /^F\d+$/.test(e.code)) return
    if (e.ctrlKey && e.altKey && e.code === 'KeyQ') return // disconnect shortcut
    if (this.cfg.layoutSwitchKey && e.code === this.cfg.layoutSwitchKey && !e.repeat) {
      e.preventDefault()
      const order: KbmLayout[] = ['foot', 'driving', 'menus']
      this.setKbmLayout(order[(order.indexOf(this.kbm.getLayout()) + 1) % order.length])
      return
    }
    if (this.kbm.keyDown(e.code)) e.preventDefault()
  }

  private onKeyUp = (e: KeyboardEvent) => {
    if (this.kbm.keyUp(e.code)) e.preventDefault()
  }

  private async lockPointer(target: HTMLElement): Promise<void> {
    try {
      // Raw (unaccelerated) mouse deltas when the platform supports it; plain lock otherwise.
      await (target.requestPointerLock as (o?: { unadjustedMovement?: boolean }) => Promise<void>)({ unadjustedMovement: true })
    } catch {
      try {
        await target.requestPointerLock()
      } catch (e) {
        this.onPointerLockError?.((e as Error).message)
      }
    }
  }

  private onMouseDown = (e: MouseEvent) => {
    if (!this.isKbmActive()) return
    if (!this.isMouseCaptured()) {
      if (this.captureSuspended) return
      // The first click only captures the mouse; it is not sent to the game.
      e.preventDefault()
      this.captureMouse()
      return
    }
    e.preventDefault()
    this.kbm.mouseDown(e.button)
  }

  private onMouseUp = (e: MouseEvent) => this.kbm.mouseUp(e.button)

  private onRawMove = (e: MouseEvent) => {
    if (this.isMouseCaptured()) this.kbm.mouseMove(e.movementX, e.movementY, performance.now())
  }

  private onWheel = (e: WheelEvent) => {
    if (!this.isMouseCaptured()) return
    e.preventDefault()
    this.kbm.wheel(e.deltaY, performance.now())
  }

  // ----- vibration -----

  vibrate(r: VibrationReport): void {
    if (!this.cfg.vibration) return
    const intensity = this.cfg.vibrationIntensity
    for (const gp of navigator.getGamepads()) {
      if (!gp || this.slots.get(gp.index) !== r.gamepadIndex || !gp.vibrationActuator) continue
      const act = gp.vibrationActuator as GamepadHapticActuator & { effects?: string[] }
      const duration = Math.max(0, Math.min(5000, r.durationMs || 0))
      if (r.leftMotor === 0 && r.rightMotor === 0 && r.leftTrigger === 0 && r.rightTrigger === 0) {
        void act.reset?.()
        continue
      }
      const useTriggers = this.cfg.triggerRumble && act.effects?.includes('trigger-rumble') && (r.leftTrigger > 0 || r.rightTrigger > 0)
      const params = {
        startDelay: Math.min(1000, r.delayMs || 0),
        duration: duration || 100,
        strongMagnitude: r.leftMotor * intensity,
        weakMagnitude: r.rightMotor * intensity,
        ...(useTriggers ? { leftTrigger: r.leftTrigger * intensity, rightTrigger: r.rightTrigger * intensity } : {})
      }
      void act.playEffect((useTriggers ? 'trigger-rumble' : 'dual-rumble') as GamepadHapticEffectType, params).catch(() => undefined)
    }
  }

  testRumble(slot: number): void {
    this.vibrate({ gamepadIndex: slot, leftMotor: 0.8, rightMotor: 0.5, leftTrigger: 0.4, rightTrigger: 0.4, durationMs: 400, delayMs: 0, repeat: 0 })
  }

  private stopAllRumble(): void {
    for (const gp of navigator.getGamepads()) void (gp?.vibrationActuator as { reset?: () => Promise<unknown> } | null)?.reset?.()
  }
}

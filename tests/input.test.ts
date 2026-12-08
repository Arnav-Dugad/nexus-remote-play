import { describe, expect, it } from 'vitest'
import { GuideChord, KeyboardMouseMapper, mapStandardGamepad, mergeStates, radialDeadzone, sameState, triggerDeadzone } from '../src/engine/input/mapping'
import { ButtonBit } from '../src/engine/protocol/inputPacket'
import { DEFAULT_CONTROLLER } from '../src/shared/settings'
import { controllerName } from '../src/engine/input/inputManager'

const pad = (pressed: number[] = [], axes = [0, 0, 0, 0], values: Record<number, number> = {}) => ({
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: values[i] ?? (pressed.includes(i) ? 1 : 0) })),
  axes
})

describe('deadzones', () => {
  it('removes drift inside the radial deadzone and rescales outside it', () => {
    expect(radialDeadzone(0.05, 0.05, 0.1)).toEqual([0, 0])
    const [x, y] = radialDeadzone(1, 0, 0.1)
    expect(x).toBeCloseTo(1)
    expect(y).toBe(0)
    const [hx] = radialDeadzone(0.55, 0, 0.1)
    expect(hx).toBeCloseTo(0.5)
    // Direction is preserved on diagonals (no "dead cross").
    const [dx, dy] = radialDeadzone(0.5, 0.5, 0.1)
    expect(dx).toBeCloseTo(dy)
  })

  it('applies trigger deadzones', () => {
    expect(triggerDeadzone(0.01, 0.02)).toBe(0)
    expect(triggerDeadzone(1, 0.2)).toBe(1)
    expect(triggerDeadzone(0.6, 0.2)).toBeCloseTo(0.5)
  })
})

describe('standard gamepad mapping', () => {
  it('maps buttons, inverts Y so +1 is up, and reads analog triggers', () => {
    const s = mapStandardGamepad(pad([0, 12, 9], [0, -1, 0.5, 1], { 7: 0.75 }), 0, DEFAULT_CONTROLLER)
    expect(s.buttons & ButtonBit.A).toBeTruthy()
    expect(s.buttons & ButtonBit.DPadUp).toBeTruthy()
    expect(s.buttons & ButtonBit.Menu).toBeTruthy()
    expect(s.ly).toBeCloseTo(1)
    expect(s.ry).toBeLessThan(0)
    expect(s.rt).toBeGreaterThan(0.7)
    expect(s.lt).toBe(0)
  })

  it('honours custom remapping (swap A and B)', () => {
    const cfg = { ...DEFAULT_CONTROLLER, buttonMap: { ...DEFAULT_CONTROLLER.buttonMap, A: 1, B: 0 } }
    const s = mapStandardGamepad(pad([0]), 0, cfg)
    expect(s.buttons & ButtonBit.B).toBeTruthy()
    expect(s.buttons & ButtonBit.A).toBeFalsy()
  })

  it('substitutes the Xbox button when View+Menu are held long enough', () => {
    const chord = new GuideChord(800)
    const st = mapStandardGamepad(pad([8, 9]), 0, DEFAULT_CONTROLLER)
    expect(chord.apply(st, 0).buttons & ButtonBit.Nexus).toBeFalsy()
    const later = chord.apply(st, 900)
    expect(later.buttons & ButtonBit.Nexus).toBeTruthy()
    expect(later.buttons & ButtonBit.View).toBeFalsy()
    // Releasing resets the chord.
    expect(chord.apply(mapStandardGamepad(pad([]), 0, DEFAULT_CONTROLLER), 1000).buttons).toBe(0)
    expect(chord.apply(st, 1100).buttons & ButtonBit.Nexus).toBeFalsy()
  })
})

describe('keyboard and mouse virtual controller', () => {
  it('maps WASD to the left stick with normalized diagonals and keys to buttons', () => {
    const k = new KeyboardMouseMapper({ ...DEFAULT_CONTROLLER, keyboardMouse: true })
    k.keyDown('KeyW')
    k.keyDown('KeyD')
    k.keyDown('Space')
    const s = k.state(0, 0)
    expect(Math.hypot(s.lx, s.ly)).toBeCloseTo(1)
    expect(s.lx).toBeGreaterThan(0)
    expect(s.ly).toBeGreaterThan(0)
    expect(s.buttons & ButtonBit.A).toBeTruthy()
    expect(k.keyDown('F13')).toBe(false)
  })

  it('maps mouse motion to the right stick with decay and clicks to triggers', () => {
    const k = new KeyboardMouseMapper(DEFAULT_CONTROLLER)
    k.mouseMove(10, -10, 100)
    const s = k.state(0, 110)
    expect(s.rx).toBeGreaterThan(0)
    expect(s.ry).toBeGreaterThan(0)
    expect(k.state(0, 200).rx).toBe(0)
    k.mouseDown(0)
    expect(k.state(0, 200).rt).toBe(1)
  })

  it('reset releases everything (prevents stuck inputs on focus loss)', () => {
    const k = new KeyboardMouseMapper(DEFAULT_CONTROLLER)
    k.keyDown('KeyW')
    k.mouseDown(0)
    k.reset()
    const s = k.state(0, 0)
    expect(s.buttons).toBe(0)
    expect(s.ly).toBe(0)
    expect(s.rt).toBe(0)
  })
})

describe('state helpers', () => {
  it('merges two sources driving one slot', () => {
    const a = { index: 0, buttons: ButtonBit.A, lx: 0.2, ly: 0, rx: 0, ry: 0, lt: 0.1, rt: 0 }
    const b = { index: 0, buttons: ButtonBit.B, lx: -0.9, ly: 0.3, rx: 0, ry: 0, lt: 0, rt: 1 }
    const m = mergeStates(a, b)
    expect(m.buttons).toBe(ButtonBit.A | ButtonBit.B)
    expect(m.lx).toBe(-0.9)
    expect(m.rt).toBe(1)
    expect(m.lt).toBe(0.1)
  })

  it('detects unchanged states', () => {
    const a = { index: 0, buttons: 0, lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0 }
    expect(sameState(a, { ...a })).toBe(true)
    expect(sameState(a, { ...a, lx: 0.01 })).toBe(false)
    expect(sameState(undefined, a)).toBe(false)
  })

  it('names common controllers', () => {
    expect(controllerName('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('Xbox Controller')
    expect(controllerName('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('DualSense')
    expect(controllerName('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)')).toBe('DualShock 4')
  })
})

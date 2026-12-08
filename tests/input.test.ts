import { describe, expect, it, vi } from 'vitest'
import { GuideChord, KeyboardMouseMapper, mapStandardGamepad, mergeStates, mouseToStick, radialDeadzone, sameState, triggerDeadzone } from '../src/engine/input/mapping'
import { ButtonBit } from '../src/engine/protocol/inputPacket'
import { DEFAULT_CONTROLLER, KBM_LAYOUT_OVERRIDES, layoutKeyMap } from '../src/shared/settings'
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
  const cfg = { ...DEFAULT_CONTROLLER, kbmMode: 'on' as const }

  it('maps WASD to the left stick with normalized diagonals and keys to buttons', () => {
    const k = new KeyboardMouseMapper(cfg)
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

  it('supports several keys for one control and Ctrl/Alt as game keys', () => {
    const k = new KeyboardMouseMapper(cfg)
    k.keyDown('ControlLeft')
    expect(k.state(0, 0).buttons & ButtonBit.B).toBeTruthy()
    k.keyUp('ControlLeft')
    k.keyDown('Backspace')
    expect(k.state(0, 0).buttons & ButtonBit.B).toBeTruthy()
  })

  it('walk modifier scales movement down', () => {
    const k = new KeyboardMouseMapper(cfg)
    k.keyDown('KeyW')
    expect(k.state(0, 0).ly).toBeCloseTo(1)
    k.keyDown('AltLeft')
    expect(k.state(0, 0).ly).toBeCloseTo(0.45)
  })

  it('maps mouse buttons through the mouse map, including side buttons', () => {
    const k = new KeyboardMouseMapper(cfg)
    k.mouseDown(0)
    k.mouseDown(2)
    k.mouseDown(3)
    const s = k.state(0, 0)
    expect(s.rt).toBe(1)
    expect(s.lt).toBe(1)
    expect(s.buttons & ButtonBit.LeftShoulder).toBeTruthy()
    k.mouseUp(0)
    expect(k.state(0, 0).rt).toBe(0)
  })

  it('turns a wheel tick into a short press of the mapped control', () => {
    const k = new KeyboardMouseMapper(cfg)
    k.wheel(-120, 1000)
    expect(k.state(0, 1010).buttons & ButtonBit.DPadUp).toBeTruthy()
    expect(k.state(0, 1200).buttons & ButtonBit.DPadUp).toBeFalsy()
    k.wheel(120, 2000)
    expect(k.state(0, 2010).buttons & ButtonBit.DPadDown).toBeTruthy()
  })

  it('reset releases everything (prevents stuck inputs on focus loss)', () => {
    const k = new KeyboardMouseMapper(cfg)
    k.keyDown('KeyW')
    k.mouseDown(0)
    k.reset()
    const s = k.state(0, 0)
    expect(s.buttons).toBe(0)
    expect(s.ly).toBe(0)
    expect(s.rt).toBe(0)
  })
})

describe('keyboard layouts', () => {
  it('Driving: W accelerates (RT), S brakes (LT), A/D still steer, Space is the handbrake (RB)', () => {
    const k = new KeyboardMouseMapper({ ...DEFAULT_CONTROLLER, kbmLayout: 'driving' })
    k.keyDown('KeyW')
    k.keyDown('KeyA')
    k.keyDown('Space')
    const s = k.state(0, 0)
    expect(s.rt).toBe(1)
    expect(s.ly).toBe(0)
    expect(s.lx).toBeLessThan(0)
    expect(s.buttons & ButtonBit.RightShoulder).toBeTruthy()
    expect(s.buttons & ButtonBit.A).toBeFalsy()
  })

  it('Menus: WASD move the D-pad and Space selects', () => {
    const k = new KeyboardMouseMapper({ ...DEFAULT_CONTROLLER, kbmLayout: 'menus' })
    k.keyDown('KeyS')
    k.keyDown('Space')
    const s = k.state(0, 0)
    expect(s.buttons & ButtonBit.DPadDown).toBeTruthy()
    expect(s.buttons & ButtonBit.A).toBeTruthy()
    expect(s.ly).toBe(0)
  })

  it('switching layout releases held keys so nothing stays pressed with its old meaning', () => {
    const k = new KeyboardMouseMapper(DEFAULT_CONTROLLER)
    k.keyDown('KeyW')
    expect(k.state(0, 0).ly).toBeCloseTo(1)
    k.setLayout('driving')
    const s = k.state(0, 0)
    expect(s.ly).toBe(0)
    expect(s.rt).toBe(0)
    expect(k.getLayout()).toBe('driving')
  })

  it('layout overrides sit on top of the user key map', () => {
    const map = layoutKeyMap({ ...DEFAULT_CONTROLLER.keyMap, KeyX: 'Y' }, 'driving')
    expect(map.KeyW).toBe('RightTrigger')
    expect(map.KeyX).toBe('Y')
    expect(Object.values(KBM_LAYOUT_OVERRIDES.foot)).toHaveLength(0)
  })

  it('does not bind the layout switch key to a game control by default', () => {
    expect(DEFAULT_CONTROLLER.keyMap[DEFAULT_CONTROLLER.layoutSwitchKey]).toBeUndefined()
  })
})

describe('mouse look', () => {
  const m = DEFAULT_CONTROLLER.mouse

  it('returns zero for no motion and the anti-deadzone floor for tiny motion', () => {
    expect(mouseToStick(0, 0, m)).toEqual([0, 0])
    const [x] = mouseToStick(0.01, 0, m)
    expect(x).toBeGreaterThanOrEqual(m.antiDeadzone)
    expect(x).toBeLessThan(m.antiDeadzone + 0.1)
  })

  it('saturates at full deflection for fast motion and keeps direction', () => {
    const [x, y] = mouseToStick(10, 0, m)
    expect(x).toBeCloseTo(1)
    expect(y).toBeCloseTo(0)
    const [dx, dy] = mouseToStick(5, 5, { ...m, yRatio: 1 })
    expect(Math.hypot(dx, dy)).toBeCloseTo(1)
    expect(dy).toBeLessThan(0) // mouse down = look down
  })

  it('is monotonic in speed and scales with sensitivity', () => {
    const a = mouseToStick(0.3, 0, m)[0]
    const b = mouseToStick(0.6, 0, m)[0]
    expect(b).toBeGreaterThan(a)
    expect(mouseToStick(0.3, 0, { ...m, sensitivity: 2 })[0]).toBeGreaterThan(a)
  })

  it('honours invert Y and vertical ratio', () => {
    const normal = mouseToStick(0, -0.5, { ...m, antiDeadzone: 0 })[1]
    expect(normal).toBeGreaterThan(0) // mouse up = look up
    expect(mouseToStick(0, -0.5, { ...m, antiDeadzone: 0, invertY: true })[1]).toBeCloseTo(-normal)
    expect(mouseToStick(0, -0.5, { ...m, antiDeadzone: 0, yRatio: 0.5 })[1]).toBeLessThan(normal)
  })

  it('accumulates motion between polls and stops quickly when the mouse stops', () => {
    const k = new KeyboardMouseMapper(DEFAULT_CONTROLLER)
    k.state(0, 0)
    // 1500 counts/s for 40 ms, delivered as one event every ~1 ms (high-rate mouse), polled every 4 ms
    let t = 0
    let rx = 0
    for (let i = 0; i < 40; i++) {
      t += 1
      k.mouseMove(1.5, 0, t)
      if (i % 4 === 3) rx = k.state(0, t).rx
    }
    expect(rx).toBeGreaterThan(0.8)
    // no more motion: stick returns to zero within a few polls
    let after = 1
    for (let i = 0; i < 20; i++) {
      t += 4
      after = k.state(0, t).rx
    }
    expect(after).toBe(0)
  })

  it('does not lose movement when several events arrive between polls', () => {
    const one = new KeyboardMouseMapper(DEFAULT_CONTROLLER)
    const many = new KeyboardMouseMapper(DEFAULT_CONTROLLER)
    one.state(0, 0)
    many.state(0, 0)
    one.mouseMove(4, 0, 4)
    for (let i = 1; i <= 4; i++) many.mouseMove(1, 0, i)
    expect(many.state(0, 4).rx).toBeCloseTo(one.state(0, 4).rx, 5)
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

describe('on-screen controller', async () => {
  const { InputManager } = await import('../src/engine/input/inputManager')
  const { DEFAULT_SETTINGS } = await import('../src/shared/settings')
  it('sends held on-screen buttons as controller 1 and releases them', () => {
    vi.stubGlobal('navigator', { getGamepads: () => [] })
    const sent: { buttons: number; index: number }[][] = []
    const mgr = new InputManager({ ...DEFAULT_SETTINGS.controller, kbmMode: 'off' }, { onStates: (s) => sent.push(s), onPadsChanged: () => undefined })
    const poll = () => (mgr as unknown as { poll: () => void }).poll()
    mgr.setVirtualButtons(16 | 256) // A + D-pad up
    poll()
    expect(sent.at(-1)).toEqual([expect.objectContaining({ index: 0, buttons: 16 | 256 })])
    mgr.setVirtualButtons(0)
    poll()
    poll()
    expect(sent.at(-1)).toEqual([expect.objectContaining({ index: 0, buttons: 0 })]) // the release reaches the console
    vi.unstubAllGlobals()
  })
})

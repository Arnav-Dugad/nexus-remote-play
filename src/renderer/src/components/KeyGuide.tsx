import { useEffect } from 'react'
import type { ControllerSettings, MouseInput } from '../../../shared/types'
import { Icon } from './Icon'

/** Friendly names for virtual controller targets. */
export const TARGET_LABEL: Record<string, string> = {
  A: 'A',
  B: 'B',
  X: 'X',
  Y: 'Y',
  LeftShoulder: 'LB',
  RightShoulder: 'RB',
  LeftTrigger: 'LT',
  RightTrigger: 'RT',
  LeftThumb: 'Left stick click',
  RightThumb: 'Right stick click',
  View: 'View',
  Menu: 'Menu',
  Nexus: 'Xbox button',
  DPadUp: 'D-pad up',
  DPadDown: 'D-pad down',
  DPadLeft: 'D-pad left',
  DPadRight: 'D-pad right',
  LeftStickUp: 'Move forward',
  LeftStickDown: 'Move back',
  LeftStickLeft: 'Move left',
  LeftStickRight: 'Move right',
  RightStickUp: 'Look up',
  RightStickDown: 'Look down',
  RightStickLeft: 'Look left',
  RightStickRight: 'Look right',
  WalkModifier: 'Walk (slow move)',
  '': 'Unassigned'
}

export const MOUSE_LABEL: Record<MouseInput, string> = {
  Left: 'Left click',
  Right: 'Right click',
  Middle: 'Middle click',
  Back: 'Side button (back)',
  Forward: 'Side button (forward)',
  WheelUp: 'Wheel up',
  WheelDown: 'Wheel down'
}

/** "KeyW" -> "W", "ControlLeft" -> "Left Ctrl", "ArrowUp" -> "↑". */
export function keyLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`
  const map: Record<string, string> = {
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    ControlLeft: 'Left Ctrl',
    ControlRight: 'Right Ctrl',
    ShiftLeft: 'Left Shift',
    ShiftRight: 'Right Shift',
    AltLeft: 'Left Alt',
    AltRight: 'Right Alt',
    Space: 'Space',
    Enter: 'Enter',
    Backspace: 'Backspace',
    Tab: 'Tab',
    CapsLock: 'Caps Lock',
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backslash: '\\'
  }
  return map[code] ?? code
}

/** In-stream overlay listing the current keyboard and mouse bindings (toggle with F1). */
export function KeyGuide({ controller, onClose }: { controller: ControllerSettings; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 30000)
    return () => clearTimeout(t)
  }, [onClose])
  const byTarget = new Map<string, string[]>()
  for (const [code, target] of Object.entries(controller.keyMap)) byTarget.set(target, [...(byTarget.get(target) ?? []), keyLabel(code)])
  for (const [input, target] of Object.entries(controller.mouseMap) as [MouseInput, string][]) if (target) byTarget.set(target, [...(byTarget.get(target) ?? []), MOUSE_LABEL[input]])
  const order = Object.keys(TARGET_LABEL).filter((t) => byTarget.has(t))
  return (
    <div className="key-guide" role="dialog" aria-label="Keyboard and mouse controls">
      <div className="row between" style={{ marginBottom: 'var(--s3)' }}>
        <strong style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Icon name="keyboard" size={18} /> Keyboard & mouse controls
        </strong>
        <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>
          F1 to close
        </span>
      </div>
      <div className="key-guide-grid">
        <div className="key-guide-row">
          <span>Look / aim</span>
          <span className="keys">
            <span className="kbd">Mouse</span>
          </span>
        </div>
        {order.map((t) => (
          <div key={t} className="key-guide-row">
            <span>{TARGET_LABEL[t]}</span>
            <span className="keys">
              {byTarget.get(t)!.map((k) => (
                <span key={k} className="kbd">
                  {k}
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
      <div className="faint" style={{ fontSize: 'var(--fs-12)', marginTop: 'var(--s3)' }}>
        Esc releases the mouse · F2 statistics · F3 mini player · F7 record · F8 screenshot · F9 mute · F11 fullscreen · Ctrl+Alt+Q disconnect
      </div>
    </div>
  )
}

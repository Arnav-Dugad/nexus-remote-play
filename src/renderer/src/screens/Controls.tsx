import { useState } from 'react'
import { KBM_LAYOUT_OVERRIDES, KBM_LAYOUTS, layoutKeyMap } from '../../../shared/settings'
import type { KbmLayout, MouseInput } from '../../../shared/types'
import { MOUSE_LABEL, keyLabel } from '../components/KeyGuide'
import { Segmented } from '../components/ui'
import { useStore } from '../lib/store'
import { InputTester } from './Settings'

/** Short labels that fit on a key cap. */
const SHORT: Record<string, string> = {
  A: 'A',
  B: 'B',
  X: 'X',
  Y: 'Y',
  LeftShoulder: 'LB',
  RightShoulder: 'RB',
  LeftTrigger: 'LT',
  RightTrigger: 'RT',
  LeftThumb: 'L-stick click',
  RightThumb: 'R-stick click',
  View: 'View',
  Menu: 'Menu',
  Nexus: 'Xbox',
  DPadUp: 'D-pad ↑',
  DPadDown: 'D-pad ↓',
  DPadLeft: 'D-pad ←',
  DPadRight: 'D-pad →',
  LeftStickUp: 'Forward',
  LeftStickDown: 'Back',
  LeftStickLeft: 'Left',
  LeftStickRight: 'Right',
  RightStickUp: 'Look ↑',
  RightStickDown: 'Look ↓',
  RightStickLeft: 'Look ←',
  RightStickRight: 'Look →',
  WalkModifier: 'Walk'
}

/** What common controls usually do in action games (shown as a hint, games vary). */
const MEANING: Record<string, string> = {
  RightTrigger: 'Fire / accelerate',
  LeftTrigger: 'Aim / brake',
  A: 'Jump / confirm',
  B: 'Crouch / back',
  X: 'Reload / interact',
  Y: 'Switch / enter vehicle',
  LeftThumb: 'Sprint',
  RightThumb: 'Melee',
  RightShoulder: 'Handbrake',
  View: 'Map',
  Menu: 'Pause'
}

type K = [code: string, label?: string, w?: number]
const ROWS: K[][] = [
  [['Backquote'], ['Digit1'], ['Digit2'], ['Digit3'], ['Digit4'], ['Digit5'], ['Digit6'], ['Digit7'], ['Digit8'], ['Digit9'], ['Digit0'], ['Minus'], ['Equal'], ['Backspace', 'Backspace', 2]],
  [['Tab', 'Tab', 1.5], ['KeyQ'], ['KeyW'], ['KeyE'], ['KeyR'], ['KeyT'], ['KeyY'], ['KeyU'], ['KeyI'], ['KeyO'], ['KeyP'], ['BracketLeft'], ['BracketRight'], ['Backslash', '\\', 1.5]],
  [['CapsLock', 'Caps Lock', 1.8], ['KeyA'], ['KeyS'], ['KeyD'], ['KeyF'], ['KeyG'], ['KeyH'], ['KeyJ'], ['KeyK'], ['KeyL'], ['Semicolon'], ['Quote'], ['Enter', 'Enter', 2.2]],
  [['ShiftLeft', 'Shift', 2.3], ['KeyZ'], ['KeyX'], ['KeyC'], ['KeyV'], ['KeyB'], ['KeyN'], ['KeyM'], ['Comma'], ['Period'], ['Slash'], ['ShiftRight', 'Shift', 2.7]],
  [['ControlLeft', 'Ctrl', 1.5], ['MetaLeft', 'Win', 1.2], ['AltLeft', 'Alt', 1.3], ['Space', 'Space', 6.6], ['AltRight', 'Alt', 1.3], ['ControlRight', 'Ctrl', 1.5], ['Home', 'Home', 1.2]]
]
const ARROWS: K[][] = [[['', '', 1], ['ArrowUp', '↑'], ['', '', 1]], [['ArrowLeft', '←'], ['ArrowDown', '↓'], ['ArrowRight', '→']]]

function Keyboard({ map, layout, switchKey }: { map: Record<string, string>; layout: KbmLayout; switchKey: string }) {
  const changed = new Set(Object.keys(KBM_LAYOUT_OVERRIDES[layout]))
  const cap = ([code, label, w]: K, i: number) => {
    if (!code) return <span key={i} style={{ flex: `${w ?? 1} 0 0` }} />
    const target = map[code]
    const isSwitch = code === switchKey
    const cls = isSwitch ? 'key layout-switch' : target ? `key mapped${changed.has(code) ? ' layout' : ''}` : 'key'
    return (
      <div key={code} className={cls} style={{ ['--w' as string]: w ?? 1 }} title={target ? `${keyLabel(code)}: ${SHORT[target] ?? target}${MEANING[target] ? ` (${MEANING[target]})` : ''}` : keyLabel(code)}>
        <span>{label ?? keyLabel(code)}</span>
        <span className="action">{isSwitch ? 'Switch layout' : target ? (SHORT[target] ?? target) : ''}</span>
      </div>
    )
  }
  return (
    <div className="row" style={{ alignItems: 'flex-end', gap: 18 }}>
      <div className="kb" style={{ flex: 1 }} aria-label="Keyboard layout">
        {ROWS.map((r, i) => (
          <div key={i} className="kb-row">
            {r.map(cap)}
          </div>
        ))}
      </div>
      <div className="kb" style={{ width: 200 }} aria-label="Arrow keys">
        {ARROWS.map((r, i) => (
          <div key={i} className="kb-row">
            {r.map(cap)}
          </div>
        ))}
      </div>
    </div>
  )
}

function MouseMap({ mouseMap }: { mouseMap: Record<MouseInput, string> }) {
  const rows: [MouseInput | 'Move', string][] = [['Move', 'Look / aim (right stick)'], ...(Object.entries(mouseMap) as [MouseInput, string][]).map(([k, v]) => [k, v ? `${SHORT[v] ?? v}${MEANING[v] ? ` · ${MEANING[v]}` : ''}` : 'Unassigned'] as [MouseInput, string])]
  return (
    <div className="rows">
      {rows.map(([k, v]) => (
        <div key={k} className="row-item" style={{ padding: '10px 2px' }}>
          <span style={{ flex: 1, color: 'var(--text-2)' }}>{k === 'Move' ? 'Move the mouse' : MOUSE_LABEL[k]}</span>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  )
}

export function ControlsScreen() {
  const { settings, saveSettings, navigate } = useStore()
  const c = settings.controller
  const [view, setView] = useState<KbmLayout>(c.kbmLayout)
  const map = layoutKeyMap(c.keyMap, view)
  const setC = (patch: Partial<typeof c>) => void saveSettings((x) => ({ ...x, controller: { ...x.controller, ...patch } }))

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Keyboard & mouse</h1>
          <p>No controller needed. Your keys and mouse become an Xbox controller, so every game works.</p>
        </div>
        <Segmented
          label="Keyboard and mouse mode"
          value={c.kbmMode}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'auto', label: 'Auto' },
            { value: 'on', label: 'Always on' }
          ]}
          onChange={(v) => setC({ kbmMode: v })}
        />
      </div>

      <section>
        <h2 className="rail-title">Pick a layout</h2>
        <div className="grid cols-3">
          {KBM_LAYOUTS.map((l) => (
            <button
              key={l.id}
              className="choice"
              aria-pressed={view === l.id}
              onClick={() => {
                setView(l.id)
                setC({ kbmLayout: l.id })
              }}
            >
              <strong style={{ fontSize: 17 }}>{l.name}</strong>
              <span className="muted" style={{ fontSize: 13 }}>{l.summary}</span>
              {c.kbmLayout === l.id && <span style={{ fontSize: 12, color: 'var(--accent-text)', fontWeight: 700 }}>Starts with this layout</span>}
            </button>
          ))}
        </div>
        <p className="muted" style={{ marginTop: 14 }}>
          While playing, press <span className="kbd">{keyLabel(c.layoutSwitchKey || 'CapsLock')}</span> to switch layouts, for example from On foot to Driving when you get in a car. <span className="kbd">F1</span> shows the keys and <span className="kbd">Esc</span> frees the mouse.
        </p>
      </section>

      <section>
        <div className="row between" style={{ marginBottom: 16 }}>
          <h2 className="rail-title" style={{ margin: 0 }}>
            {KBM_LAYOUTS.find((l) => l.id === view)?.name} keys
          </h2>
          <button className="btn sm secondary" onClick={() => navigate('settings', { section: 'controller' })}>
            Change keys
          </button>
        </div>
        <div className="card" style={{ padding: 20 }}>
          <Keyboard map={map} layout={view} switchKey={c.layoutSwitchKey} />
          <div className="row wrap" style={{ gap: 20, marginTop: 16, fontSize: 12 }}>
            <span className="row" style={{ gap: 6 }}>
              <span className="swatch" /> Used in every layout
            </span>
            {view !== 'foot' && (
              <span className="row" style={{ gap: 6 }}>
                <span className="swatch layout" /> Different in this layout
              </span>
            )}
            <span className="row" style={{ gap: 6 }}>
              <span className="swatch layout-switch" /> Switch layout
            </span>
          </div>
        </div>
      </section>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.4fr)', alignItems: 'start' }}>
        <section>
          <h2 className="rail-title">Mouse</h2>
          <div className="card" style={{ padding: '6px 20px' }}>
            <MouseMap mouseMap={c.mouseMap} />
          </div>
          <p className="muted" style={{ marginTop: 12, fontSize: 13 }}>
            Mouse look too slow or too fast? Adjust sensitivity in Settings › Controller.
          </p>
        </section>
        <section>
          <h2 className="rail-title">Try it</h2>
          <div className="card">
            <InputTester />
          </div>
        </section>
      </div>
    </div>
  )
}

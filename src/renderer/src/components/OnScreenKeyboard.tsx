import { useEffect, useRef, useState } from 'react'
import { PadGlyph } from './ButtonHints'

/**
 * Controller keyboard: A on a text box opens it; the D-pad moves between keys, A types, X deletes,
 * Y adds a space, B (or Done) closes it. Typing goes straight into the box, as if typed.
 */

let target: HTMLInputElement | null = null
const subs = new Set<() => void>()
const notify = () => subs.forEach((fn) => fn())

export const isTextInput = (el: Element | null): el is HTMLInputElement =>
  el instanceof HTMLInputElement && ['text', 'search', 'email', 'url', ''].includes(el.type) && !el.readOnly && !el.disabled

export function openKeyboard(input: HTMLInputElement): void {
  target = input
  notify()
}
export function closeKeyboard(): void {
  const t = target
  target = null
  notify()
  t?.focus({ preventScroll: true })
}
export const keyboardOpen = (): boolean => target !== null

/** Sets the box's value the way typing does, so React and every listener see the change. */
function setValue(input: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
export function typeKey(key: string): void {
  if (!target) return
  if (key === 'Backspace') setValue(target, target.value.slice(0, -1))
  else if (key === 'Clear') setValue(target, '')
  else setValue(target, (target.value + key).slice(0, target.maxLength > 0 ? target.maxLength : 200))
  notify() // the preview line shows the new text
}

const ROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl\'', 'zxcvbnm,.-']

export function OnScreenKeyboard() {
  const [, bump] = useState(0)
  const [caps, setCaps] = useState(false)
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const fn = () => bump((n) => n + 1)
    subs.add(fn)
    return () => void subs.delete(fn)
  }, [])
  const open = target !== null
  useEffect(() => {
    if (open) first.current?.focus({ preventScroll: true })
  }, [open])
  if (!target) return null
  const label = target.getAttribute('aria-label') || target.placeholder || 'Type'
  const value = target.value
  const key = (k: string, i: number, row: number) => {
    const ch = caps ? k.toUpperCase() : k
    return (
      <button key={k} ref={row === 1 && i === 0 ? first : undefined} className="osk-key" onClick={() => typeKey(ch)} aria-label={ch}>
        {ch}
      </button>
    )
  }
  return (
    <div className="osk" role="dialog" aria-label={`Keyboard: ${label}`}>
      <div className="osk-field">
        <span className="osk-label">{label}</span>
        <span className="osk-value">
          {value || <span className="osk-placeholder">{target.placeholder}</span>}
          <i className="osk-caret" aria-hidden />
        </span>
      </div>
      {ROWS.map((r, row) => (
        <div key={r} className="osk-row">
          {[...r].map((k, i) => key(k, i, row))}
        </div>
      ))}
      <div className="osk-row">
        <button className={`osk-key wide ${caps ? 'on' : ''}`} aria-pressed={caps} onClick={() => setCaps((c) => !c)}>
          Shift
        </button>
        <button className="osk-key space" onClick={() => typeKey(' ')}>
          Space <PadGlyph b="Y" />
        </button>
        <button className="osk-key wide" onClick={() => typeKey('Backspace')} aria-label="Delete">
          Delete <PadGlyph b="X" />
        </button>
        <button className="osk-key wide" onClick={() => typeKey('Clear')}>
          Clear
        </button>
        <button className="osk-key wide done" onClick={closeKeyboard}>
          Done <PadGlyph b="B" />
        </button>
      </div>
    </div>
  )
}

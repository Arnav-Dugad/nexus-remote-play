import { useEffect, useRef, useState } from 'react'
import { playUiSound } from '../lib/sounds'
import { closeKeyboard, isTextInput, keyboardOpen, openKeyboard, typeKey } from '../components/OnScreenKeyboard'

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

function visible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
}

/** Moves focus to the nearest focusable element in the given direction (spatial navigation). */
export function moveFocus(dir: 'up' | 'down' | 'left' | 'right'): boolean {
  const root = document.querySelector<HTMLElement>('.osk') ?? document.querySelector<HTMLElement>('.modal, .palette, .lightbox') ?? document.querySelector<HTMLElement>('.pad-scope') ?? document.body
  const all = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible)
  const cur = document.activeElement as HTMLElement | null
  if (!cur || !all.includes(cur)) {
    // Start in the page content (not the top bar), like the console does.
    const first = all.find((el) => el.closest('.content, .modal, .palette, .lightbox')) ?? all[0]
    first?.focus()
    return !!first
  }
  const a = cur.getBoundingClientRect()
  const ax = a.left + a.width / 2
  const ay = a.top + a.height / 2
  let best: HTMLElement | null = null
  let bestScore = Infinity
  for (const el of all) {
    if (el === cur) continue
    const b = el.getBoundingClientRect()
    const bx = b.left + b.width / 2
    const by = b.top + b.height / 2
    const dx = bx - ax
    const dy = by - ay
    const along = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy
    const across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx)
    if (along <= 2) continue
    const score = along + across * 2.5
    if (score < bestScore) {
      bestScore = score
      best = el
    }
  }
  if (best) {
    best.focus({ preventScroll: true })
    best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: document.documentElement.dataset.reducedMotion === 'true' ? 'auto' : 'smooth' })
    return true
  }
  return false
}

/** 'pad' after controller input, 'pointer' after mouse or keyboard; drives the button-hint bar. */
export type InputMode = 'pad' | 'pointer'
let mode: InputMode = 'pointer'
const listeners = new Set<(m: InputMode) => void>()
function setMode(m: InputMode): void {
  if (m === mode) return
  mode = m
  document.documentElement.dataset.input = m
  listeners.forEach((l) => l(m))
}
if (typeof window !== 'undefined') {
  const toPointer = () => setMode('pointer')
  window.addEventListener('mousemove', toPointer, { passive: true })
  window.addEventListener('mousedown', toPointer, { passive: true })
  window.addEventListener('keydown', (e) => e.isTrusted && toPointer())
}
export function useInputMode(): InputMode {
  const [m, setM] = useState(mode)
  useEffect(() => {
    listeners.add(setM)
    return () => void listeners.delete(setM)
  }, [])
  return m
}

/**
 * Controller-first navigation of the interface (outside of streaming):
 * D-pad / left stick move focus, A activates, B goes back, LB/RB switch sections.
 */
export function useGamepadNav(enabled: boolean, handlers: { back: () => void; prevSection: () => void; nextSection: () => void; search?: () => void }): void {
  // Handlers change with every route; reading them through a ref keeps one poll loop (and one
  // record of held buttons) alive, so a button still held across a page change never fires twice.
  const ref = useRef(handlers)
  ref.current = handlers
  useEffect(() => {
    if (!enabled) return
    const held = new Map<string, number>()
    const h = () => ref.current
    const timer = setInterval(() => {
      const gp = navigator.getGamepads().find((g) => g && g.connected && g.mapping === 'standard')
      if (!gp) return
      const now = performance.now()
      const press = (key: string, down: boolean, repeat: boolean, fn: () => void) => {
        if (!down) {
          held.delete(key)
          return
        }
        const since = held.get(key)
        if (since === undefined) {
          held.set(key, now)
          fn()
        } else if (repeat && now - since > 380) {
          held.set(key, now - 300) // repeat every ~80ms after the initial delay
          fn()
        }
      }
      const b = (i: number) => !!gp.buttons[i]?.pressed
      const ax = gp.axes[0] ?? 0
      const ay = gp.axes[1] ?? 0
      const ry = gp.axes[3] ?? 0
      if (gp.buttons.some((x) => x.pressed) || Math.abs(ax) > 0.6 || Math.abs(ay) > 0.6 || Math.abs(ry) > 0.3) setMode('pad')
      const nav = (d: 'up' | 'down' | 'left' | 'right') => () => playUiSound(moveFocus(d) ? 'move' : 'edge')
      press('up', b(12) || ay < -0.6, true, nav('up'))
      press('down', b(13) || ay > 0.6, true, nav('down'))
      press('left', b(14) || ax < -0.6, true, nav('left'))
      press('right', b(15) || ax > 0.6, true, nav('right'))
      press('a', b(0), false, () => {
        const el = document.activeElement as HTMLElement | null
        if (el && el !== document.body) {
          playUiSound('select')
          // A text box has nothing to click: A opens the on-screen keyboard for it.
          if (isTextInput(el) && !keyboardOpen()) openKeyboard(el)
          else el.click()
        }
      })
      press('b', b(1), false, () => {
        playUiSound('back')
        if (keyboardOpen()) closeKeyboard()
        else h().back()
      })
      press('x', b(2), true, () => keyboardOpen() && typeKey('Backspace'))
      press('y', b(3), false, () => (keyboardOpen() ? typeKey(' ') : h().search?.()))
      press('lb', b(4), false, () => {
        if (keyboardOpen()) return
        playUiSound('tab')
        h().prevSection()
      })
      press('rb', b(5), false, () => {
        if (keyboardOpen()) return
        playUiSound('tab')
        h().nextSection()
      })
      // Right stick scrolls the page (or an open dialog) smoothly.
      if (Math.abs(ry) > 0.2) {
        const box = document.querySelector<HTMLElement>('.modal .modal-body, .palette-list') ?? document.querySelector<HTMLElement>('.content')
        box?.scrollBy({ top: Math.sign(ry) * Math.pow(Math.abs(ry), 2) * 28 })
      }
    }, 33)
    return () => clearInterval(timer)
  }, [enabled])
}

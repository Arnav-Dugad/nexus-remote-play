import { useEffect } from 'react'

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

function visible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
}

/** Moves focus to the nearest focusable element in the given direction (spatial navigation). */
export function moveFocus(dir: 'up' | 'down' | 'left' | 'right'): void {
  const root = document.querySelector<HTMLElement>('.modal') ?? document.body
  const all = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible)
  const cur = document.activeElement as HTMLElement | null
  if (!cur || !all.includes(cur)) {
    all[0]?.focus()
    return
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
    best.focus()
    best.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
}

/**
 * Controller-first navigation of the interface (outside of streaming):
 * D-pad / left stick move focus, A activates, B goes back, LB/RB switch sections.
 */
export function useGamepadNav(enabled: boolean, handlers: { back: () => void; prevSection: () => void; nextSection: () => void }): void {
  useEffect(() => {
    if (!enabled) return
    const held = new Map<string, number>()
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
      press('up', b(12) || ay < -0.6, true, () => moveFocus('up'))
      press('down', b(13) || ay > 0.6, true, () => moveFocus('down'))
      press('left', b(14) || ax < -0.6, true, () => moveFocus('left'))
      press('right', b(15) || ax > 0.6, true, () => moveFocus('right'))
      press('a', b(0), false, () => (document.activeElement as HTMLElement | null)?.click())
      press('b', b(1), false, handlers.back)
      press('lb', b(4), false, handlers.prevSection)
      press('rb', b(5), false, handlers.nextSection)
    }, 33)
    return () => clearInterval(timer)
  }, [enabled, handlers])
}

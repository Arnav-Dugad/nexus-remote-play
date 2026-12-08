import { app, screen, type BrowserWindow, type Rectangle } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { isMini } from './miniPlayer'

export interface WindowState {
  x?: number
  y?: number
  width: number
  height: number
  maximized: boolean
}

const file = () => path.join(app.getPath('userData'), 'window-state.json')

/** Clamps a saved rectangle so it is usable on the current displays (monitors may have changed since). */
export function fitToDisplays(state: WindowState, displays: Rectangle[]): WindowState {
  const width = Math.max(1024, Math.round(state.width))
  const height = Math.max(640, Math.round(state.height))
  if (state.x === undefined || state.y === undefined) return { width, height, maximized: state.maximized }
  const r = { x: state.x, y: state.y, width, height }
  // Visible if at least a 120×80 patch of the title bar area lands on some display.
  const visible = displays.some((d) => {
    const ix = Math.min(r.x + r.width, d.x + d.width) - Math.max(r.x, d.x)
    const iy = Math.min(r.y + 80, d.y + d.height) - Math.max(r.y, d.y)
    return ix >= 120 && iy >= 40
  })
  if (!visible) return { width, height, maximized: state.maximized }
  return { ...r, maximized: state.maximized }
}

export function loadWindowState(): WindowState | null {
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf8')) as Partial<WindowState>
    if (typeof raw.width !== 'number' || typeof raw.height !== 'number') return null
    const s: WindowState = {
      width: raw.width,
      height: raw.height,
      x: typeof raw.x === 'number' ? raw.x : undefined,
      y: typeof raw.y === 'number' ? raw.y : undefined,
      maximized: raw.maximized === true
    }
    return fitToDisplays(s, screen.getAllDisplays().map((d) => d.workArea))
  } catch {
    return null
  }
}

/** Saves the normal (non-maximized, non-fullscreen) bounds plus the maximized flag, debounced. */
export function trackWindowState(win: BrowserWindow): void {
  let timer: NodeJS.Timeout | undefined
  const save = () => {
    // The mini player's small corner window is never remembered as the normal size.
    if (win.isDestroyed() || win.isFullScreen() || win.isMinimized() || isMini()) return
    const b = win.getNormalBounds()
    const state: WindowState = { x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized() }
    try {
      fs.writeFileSync(file(), JSON.stringify(state))
    } catch {
      /* best effort */
    }
  }
  const later = () => {
    clearTimeout(timer)
    timer = setTimeout(save, 400)
  }
  win.on('resize', later)
  win.on('move', later)
  win.on('maximize', save)
  win.on('unmaximize', save)
  win.on('close', () => {
    clearTimeout(timer)
    save()
  })
}

import { screen, type BrowserWindow, type Rectangle } from 'electron'

/**
 * Mini player: the stream in a small always-on-top 16:9 window in a corner of the screen, so it
 * can stay in view while you do something else (a matchmaking queue, a download, a cutscene).
 * The normal window's size, position, maximized and full-screen state come back when it ends.
 */

const NORMAL_MIN = { width: 1024, height: 640 }
const TITLE_BAR = 56

let saved: { bounds: Rectangle; maximized: boolean; fullscreen: boolean } | null = null

export const isMini = (): boolean => saved !== null

/** A 16:9 window `width` wide in the bottom-right corner of a work area, 24 px from the edges. Exported for tests. */
export function miniBounds(work: Rectangle, width = 480): Rectangle {
  const w = Math.round(Math.min(width, work.width * 0.6))
  const h = Math.round((w * 9) / 16)
  return { x: work.x + work.width - w - 24, y: work.y + work.height - h - 24, width: w, height: h }
}

export function setMiniPlayer(win: BrowserWindow, on: boolean): boolean {
  if (win.isDestroyed() || on === isMini()) return isMini()
  if (on) {
    saved = { bounds: win.getNormalBounds(), maximized: win.isMaximized(), fullscreen: win.isFullScreen() }
    const shrink = () => {
      if (win.isDestroyed() || !isMini()) return
      if (win.isMaximized()) win.unmaximize()
      win.setMinimumSize(320, 180)
      win.setAlwaysOnTop(true, 'floating')
      win.setBounds(miniBounds(screen.getDisplayMatching(win.getBounds()).workArea))
      win.setAspectRatio(16 / 9)
      win.setTitleBarOverlay({ height: 30 })
    }
    if (win.isFullScreen()) {
      win.once('leave-full-screen', () => setTimeout(shrink, 50))
      win.setFullScreen(false)
    } else shrink()
  } else {
    const back = saved!
    saved = null
    win.setAspectRatio(0)
    win.setAlwaysOnTop(false)
    win.setMinimumSize(NORMAL_MIN.width, NORMAL_MIN.height)
    win.setTitleBarOverlay({ height: TITLE_BAR })
    win.setBounds(back.bounds)
    if (back.maximized) win.maximize()
    if (back.fullscreen) win.setFullScreen(true)
  }
  return isMini()
}

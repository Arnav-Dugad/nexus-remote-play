import { app, Menu, nativeImage, Notification, Tray, type BrowserWindow } from 'electron'
import path from 'node:path'
import { logger } from './log'

const log = logger('background')

/**
 * "Keep running in the background": closing the window hides it to the notification area, so
 * friend notifications keep working; the tray icon opens the app, starts Remote Play, or quits.
 */
export class Background {
  private tray: Tray | null = null
  private consoles: { serverId: string; name: string }[] = []
  private hinted = false

  constructor(
    private opts: {
      window: () => BrowserWindow | null
      action: (a: string) => void
      quit: () => void
    }
  ) {}

  /** Turns the tray icon on or off to match the setting. */
  set(enabled: boolean): void {
    if (enabled && !this.tray) {
      const icon = nativeImage.createFromPath(path.join(__dirname, '../../resources/icon.png')).resize({ width: 16, height: 16, quality: 'best' })
      this.tray = new Tray(icon)
      this.tray.setToolTip('Arnav Xbox Streaming')
      this.tray.on('click', () => this.show())
      this.menu()
      log.info('Tray icon on')
    } else if (!enabled && this.tray) {
      this.tray.destroy()
      this.tray = null
      log.info('Tray icon off')
    }
  }

  get active(): boolean {
    return this.tray !== null
  }

  /** Consoles offered as "Play on …" in the tray menu (the jump list's list). */
  setConsoles(list: { serverId: string; name: string }[]): void {
    this.consoles = list.slice(0, 5)
    this.menu()
  }

  show(): void {
    const w = this.opts.window()
    if (!w) return
    if (w.isMinimized()) w.restore()
    w.show()
    w.focus()
  }

  /** Hides the window instead of closing it; the first time, says where the app went. */
  hide(): void {
    this.opts.window()?.hide()
    if (!this.hinted && Notification.isSupported()) {
      this.hinted = true
      new Notification({ title: 'Still running in the background', body: 'Friend notifications stay on. Select the icon in the notification area to open the app, or right-click it to quit.', silent: true }).show()
    }
  }

  private menu(): void {
    if (!this.tray) return
    const items: Electron.MenuItemConstructorOptions[] = [
      { label: 'Open Arnav Xbox Streaming', click: () => this.show() },
      ...this.consoles.map((c) => ({ label: `Play on ${c.name.slice(0, 40)}`, click: () => (this.show(), this.opts.action(`play:${c.serverId}`)) })),
      { type: 'separator' },
      { label: 'Quit', click: () => this.opts.quit() }
    ]
    this.tray.setContextMenu(Menu.buildFromTemplate(items))
  }
}

/** Start with Windows (packaged builds only: a development build would register electron.exe). */
export function setStartWithWindows(on: boolean): void {
  if (!app.isPackaged || process.platform !== 'win32') return
  app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] })
}

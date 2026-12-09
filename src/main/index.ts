import { app, BrowserWindow, crashReporter, dialog, ipcMain, Menu, net, powerMonitor, protocol, session, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { IPC, type IpcResult } from '../shared/ipc'
import { redactString, redactValue } from '../shared/redact'
import type { LogEntryForUi, PowerCommand, RemoteIceCandidate, SessionRecord, StartSessionOptions } from '../shared/types'
import { AuthError, XboxAuth } from './auth/xboxAuth'
import { hardwareInfo, probeNetwork } from './diagnostics'
import { HttpError, NetworkError } from './http'
import { closeLog, log, logDir, logger, recentLogs } from './log'
import { HistoryStore, SecureStore, SettingsStore } from './stores'
import { Updater } from './updater'
import { devCapture, installDemoData } from './devCapture'
import { devProbe } from './devProbe'
import { isMini, setMiniPlayer } from './miniPlayer'
import { watchFriends } from './friendAlerts'
import { Background, setStartWithWindows } from './background'
import { xboxStatus } from './xboxStatus'
import { issueUrl } from './problemReport'
import { Companion } from './companion'
import { companionPage } from './companionPage'
import { demoAchievements } from './devCapture'
import { SessionFailedError, XHomeClient } from './xbox/xhome'
import { captureName, clipBegin, clipChunk, clipEnd, closeAllClips, copyCapture, deleteCapture, listCaptures, revealCapture, screenshotDir, serveCapture } from './captures'
import { loadWindowState, trackWindowState } from './windowState'
import { parseLaunchAction } from './launchAction'
import { applyWindowsGpuPreference } from './gpuPreference'
import { artColor, imageDataUrl } from './artColor'
import { storeProducts } from './storeCatalog'
import { beginNetMode, endNetMode } from './netmode'
import { watchBatteries, type PadBattery } from './battery'
import { buildBackup, mergeImportedSettings, parseBackup, summarize, BRAND_FILE, type BackupFile } from './backup'

const mlog = logger('main')

// ---------------------------------------------------------------------------------------------
// Process-level setup (must run before `ready`)
// ---------------------------------------------------------------------------------------------
app.setAppUserModelId('com.arnavdugad.nexus')
// The app was renamed from NEXUS to Arnav Xbox Streaming. Electron derives the data folder from the
// product name, so pin it to the original folder: sign-in, settings, history and brand images survive.
if (!process.env.NEXUS_USERDATA) app.setPath('userData', path.join(app.getPath('appData'), 'NEXUS'))
// Development only: isolated profile directory for automated visual checks.
if (!app.isPackaged && process.env.NEXUS_USERDATA) {
  app.setPath('userData', process.env.NEXUS_USERDATA)
  // Dev capture runs never write into the developer's real Pictures/Videos folders.
  app.setPath('pictures', path.join(process.env.NEXUS_USERDATA, 'pictures'))
  app.setPath('videos', path.join(process.env.NEXUS_USERDATA, 'videos'))
}
crashReporter.start({ uploadToServer: false }) // local minidumps only, never uploaded

if (!app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}

// Brand images the user is licensed to use live in <userData>/brand and survive updates.
// They are served read-only through nexus-brand://asset/<slot>.<ext>.
protocol.registerSchemesAsPrivileged([
  { scheme: 'nexus-brand', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'nexus-capture', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
])
const brandDir = () => path.join(app.getPath('userData'), 'brand')

const settings = new SettingsStore()
const initial = settings.get()

// GPU selection for hybrid-graphics laptops. Applied at launch; changing it requires a restart.
if (initial.gpuPreference === 'high-performance') app.commandLine.appendSwitch('force_high_performance_gpu')
else if (initial.gpuPreference === 'low-power') app.commandLine.appendSwitch('force_low_power_gpu')

// Streaming must not be throttled when the window is partially covered or in the background.
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-background-timer-throttling')
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
app.commandLine.appendSwitch('enable-features', 'WebRtcAllowH265Receive')
// Full-resolution WebGPU timestamp queries (otherwise quantized to 100 us), so per-pass GPU cost is measurable.
app.commandLine.appendSwitch('enable-webgpu-developer-features')
// Chromium hides host ICE candidates behind mDNS names. A console on the same LAN cannot resolve
// those, so a native client exposes the real host candidate to allow a direct local connection.
if (initial.network.disableMdnsHostObfuscation) app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns')

const secure = new SecureStore()
const auth = new XboxAuth(secure)
const xhome = new XHomeClient(auth)
// Phone companion: next achievements for the game in front (demo data in the development demo).
const companion = new Companion(async (titleId) => {
  const summary = !app.isPackaged && process.env.NEXUS_DEMO === '1' ? demoAchievements(titleId) : auth.account().xuid ? await xhome.achievements(auth.account().xuid!, titleId) : null
  if (!summary) return null
  const next = summary.list.filter((a) => !a.unlocked).sort((a, b) => (b.rarity ?? 0) - (a.rarity ?? 0)).slice(0, 4)
  return { earned: summary.earned, total: summary.total, next: next.map((a) => ({ name: a.name, description: a.description, rarity: a.rarity, gamerscore: a.gamerscore })) }
}, companionPage)
const history = new HistoryStore()
let updater: Updater
let mainWindow: BrowserWindow | null = null
let rendererCrashes: number[] = []
const background = new Background({
  window: () => mainWindow,
  action: (a) => {
    if (mainWindow && !mainWindow.webContents.isLoading()) mainWindow.webContents.send(IPC.launchAction, a)
    else pendingLaunchAction = a
  },
  quit: () => app.quit()
})

process.on('uncaughtException', (e) => log('error', 'process', 'Uncaught exception', e))
process.on('unhandledRejection', (e) => log('error', 'process', 'Unhandled rejection', e))

// ---------------------------------------------------------------------------------------------
// Errors -> user-facing messages (never raw stack traces)
// ---------------------------------------------------------------------------------------------
function toUserError(e: unknown): { code: string; message: string; status?: number } {
  if (e instanceof AuthError) return { code: `auth.${e.code}`, message: e.message }
  if (e instanceof SessionFailedError) return { code: `session.${e.code}`, message: describeSessionFailure(e.code, e.message) }
  if (e instanceof NetworkError) return { code: 'network', message: 'Cannot reach Xbox Live. Check your internet connection and try again.' }
  if (e instanceof HttpError) {
    if (e.status === 401 || e.status === 403) return { code: 'auth.expired', message: 'Xbox Live rejected the request. Sign out and sign in again.', status: e.status }
    if (e.status === 404) return { code: 'http.404', message: 'The console or session was not found. It may be offline or Remote Play may be disabled.', status: 404 }
    if (e.status === 429) return { code: 'http.429', message: 'Xbox Live is rate-limiting requests. Wait a minute and try again.', status: 429 }
    if (e.status >= 500) return { code: 'service', message: 'Xbox Live is having problems right now. Try again shortly.', status: e.status }
    return { code: `http.${e.status}`, message: `Xbox Live returned an unexpected error (${e.status}).`, status: e.status }
  }
  return { code: 'unknown', message: (e as Error)?.message ?? 'Something went wrong.' }
}

function describeSessionFailure(code: string, message: string): string {
  const c = code.toLowerCase()
  if (c.includes('consolenotfound') || c.includes('notfound')) return 'The console could not be found. Check that it is powered on or in Sleep mode.'
  if (c.includes('remoteplay') || c.includes('disabled')) return 'Remote Play is disabled on this console. Enable it in Settings > Devices & connections > Remote features.'
  if (c.includes('busy') || c.includes('inuse')) return 'The console is busy with another streaming session.'
  return `The console could not start streaming (${code}). ${message}`
}

function handle<A extends unknown[], T>(channel: string, fn: (...args: A) => Promise<T> | T): void {
  ipcMain.handle(channel, async (_e, ...args: unknown[]): Promise<IpcResult<T>> => {
    try {
      try {
        return { ok: true, value: await fn(...(args as A)) }
      } catch (e) {
        // A saved Xbox Live web token that the service no longer accepts (password change,
        // revoked sign-in): get a new one and try once more. A 401 means nothing was done.
        if (!(e instanceof HttpError && e.status === 401 && isXboxWebHost(e.url) && auth.invalidateWebToken())) throw e
        mlog.info(`${channel}: web token rejected; retrying with a new one`)
        return { ok: true, value: await fn(...(args as A)) }
      }
    } catch (e) {
      const err = toUserError(e)
      mlog.warn(`${channel} failed: ${err.code}`, e)
      return { ok: false, error: err }
    }
  })
}

function raw<A extends unknown[], T>(channel: string, fn: (...args: A) => Promise<T> | T): void {
  ipcMain.handle(channel, async (_e, ...args: unknown[]) => fn(...(args as A)))
}

/** Xbox Live services that use the web token (not the streaming service or sign-in hosts). */
function isXboxWebHost(url: string): boolean {
  try {
    const h = new URL(url).hostname
    return h.endsWith('.xboxlive.com') && !h.includes('gssv') && !h.endsWith('auth.xboxlive.com')
  } catch {
    return false
  }
}

const isStr = (v: unknown, max = 4096): v is string => typeof v === 'string' && v.length <= max

// ---------------------------------------------------------------------------------------------
// Taskbar jump list ("Play on <console>") and the actions it launches with
// ---------------------------------------------------------------------------------------------
let pendingLaunchAction: string | null = parseLaunchAction(process.argv)

function updateJumpList(list: unknown): void {
  if (process.platform !== 'win32' || !Array.isArray(list)) return
  const exe = process.execPath
  // Unpackaged runs need the app folder before the flag; packaged builds take the flag directly.
  const prefix = app.isPackaged ? '' : `"${app.getAppPath()}" `
  const consoles = list
    .filter((c): c is { serverId: string; name: string } => !!c && isStr(c.serverId, 64) && /^[A-Za-z0-9]+$/.test(c.serverId) && isStr(c.name, 200))
    .slice(0, 5)
  background.setConsoles(consoles)
  const tasks: Electron.Task[] = consoles.map((c) => {
    const name = c.name.replace(/[\u0000-\u001f"]/g, '').slice(0, 40) || 'Xbox'
    return { program: exe, arguments: `${prefix}--nx-action=play:${c.serverId}`, iconPath: exe, iconIndex: 0, title: `Play on ${name}`, description: `Start Remote Play on ${name}` }
  })
  tasks.push({ program: exe, arguments: `${prefix}--nx-action=page:captures`, iconPath: exe, iconIndex: 0, title: 'Captures', description: 'Screenshots and clips' })
  try {
    app.setUserTasks(tasks)
  } catch (e) {
    mlog.warn(`Jump list update failed: ${(e as Error).message}`)
  }
}

// ---------------------------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------------------------
function createWindow(): void {
  const saved = loadWindowState()
  mainWindow = new BrowserWindow({
    width: saved?.width ?? 1440,
    height: saved?.height ?? 900,
    ...(saved && saved.x !== undefined && saved.y !== undefined ? { x: saved.x, y: saved.y } : {}),
    minWidth: 1024,
    minHeight: 640,
    show: false,
    backgroundColor: '#080808',
    title: 'Arnav Xbox Streaming',
    icon: path.join(__dirname, '../../resources/icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#080808', symbolColor: '#ffffff', height: 56 },
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      spellcheck: false
    }
  })

  // Closing hides to the tray when "Keep running in the background" is on (quitting still quits).
  mainWindow.on('close', (e) => {
    if (quitting || !settings.get().keepRunning) return
    e.preventDefault()
    // Back to Home before hiding: a running stream ends (the console is released), and opening
    // the app again starts fresh, like a new launch.
    mainWindow?.webContents.send(IPC.launchAction, 'page:home')
    background.hide()
  })
  // Started with Windows: stay in the tray until opened.
  const startHidden = process.argv.includes('--hidden') && settings.get().keepRunning
  // Shown at once in the app's background colour: the first paint waits for the GPU process to
  // start on the (high-performance) GPU, which can take a second on a cold launch.
  if (saved?.maximized) mainWindow.maximize()
  if (settings.get().display.launchFullscreen) mainWindow.setFullScreen(true)
  if (!startHidden) mainWindow.show()
  mlog.info(`Window shown ${Math.round(process.uptime() * 1000)} ms after process start`)
  mainWindow.once('ready-to-show', () => mlog.info(`First paint ${Math.round(process.uptime() * 1000)} ms after process start`))
  trackWindowState(mainWindow)
  mainWindow.on('enter-full-screen', () => mainWindow?.webContents.send(IPC.fullscreenChanged, true))
  mainWindow.on('leave-full-screen', () => mainWindow?.webContents.send(IPC.fullscreenChanged, false))

  // Navigation lock-down: the main window only ever shows the bundled UI.
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://') && !url.startsWith(process.env.ELECTRON_RENDERER_URL ?? '\u0000')) e.preventDefault()
  })
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    mlog.error(`Renderer process gone: ${details.reason}`)
    rendererCrashes = rendererCrashes.filter((t) => Date.now() - t < 60000)
    rendererCrashes.push(Date.now())
    void xhome.stopAll()
    if (rendererCrashes.length <= 2 && details.reason !== 'clean-exit') {
      mainWindow?.webContents.reload()
    } else if (details.reason !== 'clean-exit') {
      dialog.showErrorBox('Arnav Xbox Streaming stopped responding', 'The interface crashed repeatedly. Restart the app. A diagnostic log was saved in the logs folder.')
    }
  })

  if (!app.isPackaged && process.env.NEXUS_CAPTURE) {
    const win = mainWindow
    win.webContents.once('did-finish-load', () => void devCapture(win, process.env.NEXUS_CAPTURE!))
  }
  if (process.env.ELECTRON_RENDERER_URL) void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
}

// ---------------------------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------------------------
function registerIpc(): void {
  raw(IPC.appInfo, () => ({
    version: app.getVersion(),
    platform: `${process.platform} ${process.getSystemVersion()}`,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    userData: app.getPath('userData'),
    isPackaged: app.isPackaged,
    // Development demo (fictional data and a loopback console); impossible in packaged builds.
    demo: !app.isPackaged && process.env.NEXUS_DEMO === '1' && process.env.NEXUS_DEMO_STREAM === '1'
  }))
  raw(IPC.openExternal, async (url: unknown) => {
    if (isStr(url, 16000) && /^https:\/\//.test(url) && captureMode()) return void fs.appendFileSync(path.join(process.env.NEXUS_CAPTURE!, 'opened-urls.txt'), `${url}\n`)
    if (isStr(url, 16000) && /^https:\/\//.test(url)) await shell.openExternal(url)
  })
  raw(IPC.setFullscreen, (on: unknown) => {
    if (mainWindow && isMini()) setMiniPlayer(mainWindow, false)
    mainWindow?.setFullScreen(!!on)
  })
  handle(IPC.xboxStatus, (force: unknown) => xboxStatus(!!force))
  raw(IPC.imageData, (url: unknown, size: unknown) => (isStr(url, 2000) ? imageDataUrl(url, typeof size === 'number' && size > 0 && size <= 1920 ? Math.round(size) : undefined).catch(() => null) : null))
  raw(IPC.setMiniPlayer, (on: unknown) => (mainWindow ? setMiniPlayer(mainWindow, !!on) : false))
  raw(IPC.takeLaunchAction, () => {
    const a = pendingLaunchAction
    pendingLaunchAction = null
    return a
  })
  raw(IPC.setJumpList, (list: unknown) => updateJumpList(list))
  raw(IPC.setZoom, (f: unknown) => {
    const z = typeof f === 'number' && Number.isFinite(f) ? Math.min(1.5, Math.max(0.8, f)) : 1
    mainWindow?.webContents.setZoomFactor(z)
  })
  raw(IPC.isFullscreen, () => mainWindow?.isFullScreen() ?? false)
  raw(IPC.relaunch, () => {
    app.relaunch()
    app.exit(0)
  })
  raw(IPC.hardware, () => hardwareInfo(settings.get().gpuPreference))
  raw(IPC.openBrandFolder, async () => {
    fs.mkdirSync(brandDir(), { recursive: true })
    await shell.openPath(brandDir())
  })

  handle(IPC.deleteAllData, async () => {
    await xhome.stopAll()
    xhome.forgetAccount()
    auth.signOut()
    history.clear()
    settings.set({})
    await session.defaultSession.clearStorageData()
    await session.fromPartition('nexus-auth').clearStorageData()
    try {
      fs.rmSync(logDir(), { recursive: true, force: true })
    } catch {
      /* in use */
    }
    mlog.info('All local data deleted at user request')
  })

  handle(IPC.saveScreenshot, async (b64: unknown, title: unknown) => {
    if (!isStr(b64, 64 * 1024 * 1024)) throw new Error('Invalid screenshot data')
    const dir = screenshotDir()
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, captureName(dir, isStr(title, 200) ? title : null, 'png'))
    fs.writeFileSync(file, Buffer.from(b64, 'base64'))
    return file
  })

  handle(IPC.exportFile, async (name: unknown, content: unknown) => {
    if (!isStr(name, 200) || !isStr(content, 32 * 1024 * 1024)) throw new Error('Invalid export')
    const r = await dialog.showSaveDialog(mainWindow!, { defaultPath: path.join(app.getPath('documents'), path.basename(name)) })
    if (r.canceled || !r.filePath) return null
    fs.writeFileSync(r.filePath, content, 'utf8')
    return r.filePath
  })

  // Whole-setup export / import (to move to another PC). Tokens are never included.
  let pendingBackup: BackupFile | null = null
  handle(IPC.backupExport, async (opts: unknown) => {
    const o = (opts ?? {}) as { images?: unknown; history?: unknown }
    const file = buildBackup(settings.get(), { images: o.images === true, history: o.history === true }, { appVersion: app.getVersion(), brandDir: brandDir(), history: history.list().reverse() })
    const day = new Date().toISOString().slice(0, 10)
    // Development capture runs write to a fixed file instead of showing a dialog.
    const devFile = !app.isPackaged ? process.env.NEXUS_BACKUP_FILE : undefined
    const r = devFile ? { canceled: false, filePath: devFile } : await dialog.showSaveDialog(mainWindow!, {
      title: 'Export your setup',
      defaultPath: path.join(app.getPath('documents'), `Arnav Xbox Streaming setup ${day}.axsetup`),
      filters: [{ name: 'Arnav Xbox Streaming setup', extensions: ['axsetup'] }]
    })
    if (r.canceled || !r.filePath) return null
    fs.writeFileSync(r.filePath, JSON.stringify(file), 'utf8')
    mlog.info(`Setup exported (${file.images?.length ?? 0} images, ${file.history?.length ?? 0} sessions)`)
    return r.filePath
  })
  handle(IPC.backupInspect, async () => {
    const devFile = !app.isPackaged ? process.env.NEXUS_BACKUP_FILE : undefined
    const r = devFile ? { canceled: false, filePaths: [devFile] } : await dialog.showOpenDialog(mainWindow!, { title: 'Import a setup', properties: ['openFile'], filters: [{ name: 'Arnav Xbox Streaming setup', extensions: ['axsetup', 'json'] }] })
    if (r.canceled || !r.filePaths[0]) return null
    if (fs.statSync(r.filePaths[0]).size > 200 * 1024 * 1024) throw new Error('This file is too large to be a setup file.')
    pendingBackup = parseBackup(fs.readFileSync(r.filePaths[0], 'utf8'))
    return summarize(pendingBackup)
  })
  handle(IPC.backupApply, async (opts: unknown) => {
    const b = pendingBackup
    if (!b) throw new Error('Choose a setup file first.')
    pendingBackup = null
    const o = (opts ?? {}) as { images?: unknown; history?: unknown }
    settings.set(mergeImportedSettings(settings.get(), b.settings))
    let images = 0
    if (o.images === true && b.images?.length) {
      fs.mkdirSync(brandDir(), { recursive: true })
      for (const img of b.images) {
        fs.writeFileSync(path.join(brandDir(), img.name), Buffer.from(img.base64, 'base64'))
        images++
      }
    }
    const sessions = o.history === true && b.history?.length ? history.merge(b.history) : 0
    mlog.info(`Setup imported (${images} images, ${sessions} sessions)`)
    return { images, sessions }
  })

  handle(IPC.importFile, async () => {
    const r = await dialog.showOpenDialog(mainWindow!, { properties: ['openFile'], filters: [{ name: 'Streaming profile', extensions: ['json'] }] })
    if (r.canceled || !r.filePaths[0]) return null
    const stat = fs.statSync(r.filePaths[0])
    if (stat.size > 1024 * 1024) throw new Error('File is too large to be a profile.')
    return fs.readFileSync(r.filePaths[0], 'utf8')
  })

  // Auth
  raw(IPC.authGet, () => auth.account())
  handle(IPC.authSignInBrowser, () => auth.signInBrowser(mainWindow))
  handle(IPC.authSignInDeviceCode, () => auth.signInDeviceCode())
  raw(IPC.authCancel, () => auth.cancelSignIn())
  raw(IPC.authSignOut, async () => {
    await xhome.stopAll()
    xhome.forgetAccount()
    auth.signOut()
  })
  auth.onEvent((e) => mainWindow?.webContents.send(IPC.authEvent, e))

  // Consoles
  handle(IPC.consolesList, (force: unknown) => xhome.listConsoles(!!force))
  handle(IPC.consolesPower, (id: unknown, cmd: unknown) => {
    if (!isStr(id, 64) || !['WakeUp', 'TurnOff', 'Reboot'].includes(String(cmd))) throw new Error('Invalid power command')
    return xhome.power(id, cmd as PowerCommand)
  })
  raw(IPC.netmodeBegin, () => beginNetMode())
  raw(IPC.netmodeEnd, () => endNetMode())
  handle(IPC.consolesInstalled, (id: unknown) => {
    if (!isStr(id, 64)) throw new Error('Invalid console')
    return xhome.installedApps(id)
  })
  handle(IPC.storeProducts, (ids: unknown) => {
    const list = Array.isArray(ids) ? ids.filter((x): x is string => isStr(x, 12)).slice(0, 60) : []
    return storeProducts(list, 'US', settings.get().locale)
  })
  handle(IPC.consolesLaunch, (id: unknown, productId: unknown) => {
    if (!isStr(id, 64) || !isStr(productId, 12)) throw new Error('Invalid launch command')
    return xhome.launchTitle(id, productId)
  })

  // Friends (presence of the user's own friends; never logged or stored)
  handle(IPC.friendsList, (force: unknown) => xhome.friends(!!force))
  handle(IPC.friendsGames, (xuid: unknown) => {
    if (!isStr(xuid, 20) || !/^\d+$/.test(xuid)) throw new Error('Invalid player')
    return xhome.playerTitles(xuid)
  })
  handle(IPC.profileGet, (force: unknown) => xhome.profile(!!force))
  // Messages: read-only, kept in memory for 30 seconds, never logged or saved
  handle(IPC.messagesInbox, (force: unknown) => xhome.inbox(auth.account().xuid ?? '', !!force))
  let batteries: PadBattery[] = []
  raw(IPC.batteriesGet, () => batteries)
  watchBatteries((list) => {
    batteries = list
    mainWindow?.webContents.send(IPC.batteriesChanged, list)
  })

  // Titles (the user's own title history)
  handle(IPC.titlesRecent, (force: unknown) => {
    const xuid = auth.account().xuid
    if (!xuid) throw new AuthError('signed-out', 'Sign in to see your games.')
    return xhome.recentTitles(xuid, !!force)
  })
  handle(IPC.titlesFeatures, (id: unknown) => {
    const xuid = auth.account().xuid
    if (!xuid) throw new AuthError('signed-out', 'Sign in to see game details.')
    if (!isStr(id, 12) || !/^\d+$/.test(id)) throw new Error('Invalid title ID')
    return xhome.titleFeatures(xuid, id)
  })
  handle(IPC.titlesNowPlaying, () => {
    if (!auth.account().xuid) throw new AuthError('signed-out', 'Sign in to see what is playing.')
    return xhome.nowPlaying()
  })
  raw(IPC.titlesColor, (url: unknown) => (isStr(url, 200_000) ? artColor(url).catch(() => null) : null))
  handle(IPC.titlesAchievements, (id: unknown, force: unknown) => {
    const xuid = auth.account().xuid
    if (!xuid) throw new AuthError('signed-out', 'Sign in to see achievements.')
    if (!isStr(id, 12)) throw new Error('Invalid title ID')
    return xhome.achievements(xuid, id, !!force)
  })
  handle(IPC.titlesLookup, (id: unknown) => {
    const xuid = auth.account().xuid
    if (!xuid || !isStr(id, 24)) return null
    return xhome.lookupTitle(xuid, id)
  })

  // Captures
  raw(IPC.capList, () => listCaptures())
  handle(IPC.capRemove, (name: unknown) => deleteCapture(String(name)))
  raw(IPC.capCopy, (name: unknown) => (typeof name === 'string' ? copyCapture(name) : false))
  raw(IPC.capReveal, (name: unknown) => revealCapture(typeof name === 'string' ? name : null))
  raw(IPC.clipBegin, (ext: unknown, title: unknown) => clipBegin(ext === 'mp4' ? 'mp4' : 'webm', isStr(title, 200) ? title : null))
  ipcMain.on(IPC.clipChunk, (_e, id: unknown, chunk: unknown) => {
    if (typeof id === 'string' && chunk instanceof Uint8Array) clipChunk(id, chunk)
  })
  raw(IPC.clipEnd, (id: unknown) => clipEnd(String(id)))

  // Sessions
  handle(IPC.sessionStart, (opts: unknown) => {
    const o = opts as StartSessionOptions
    if (!o || !isStr(o.serverId, 64) || !['720p', '1080p', '1080p-hq'].includes(o.resolution) || !isStr(o.locale, 16)) throw new Error('Invalid session options')
    return xhome.startSession(o)
  })
  handle(IPC.sessionWait, (id: unknown) => xhome.waitProvisioned(String(id)))
  handle(IPC.sessionSdp, (id: unknown, sdp: unknown) => {
    if (!isStr(sdp, 64 * 1024)) throw new Error('Invalid SDP')
    return xhome.exchangeSdp(String(id), sdp)
  })
  handle(IPC.sessionIce, (id: unknown, c: unknown) => {
    if (!Array.isArray(c) || c.length > 64) throw new Error('Invalid ICE candidates')
    return xhome.exchangeIce(String(id), c as RemoteIceCandidate[])
  })
  handle(IPC.sessionKeepalive, (id: unknown) => xhome.keepalive(String(id)))
  handle(IPC.sessionStop, (id: unknown) => xhome.stop(String(id)))
  raw(IPC.sessionRecord, (rec: unknown) => {
    if (rec && typeof rec === 'object') history.add(rec as SessionRecord)
  })
  raw(IPC.sessionHistory, () => history.list())
  raw(IPC.sessionClearHistory, () => history.clear())

  // Settings
  raw(IPC.settingsGet, () => settings.get())
  raw(IPC.settingsSet, (next: unknown) => settings.set(next))
  let lastGpuPref = settings.get().gpuPreference
  let lastStart = settings.get().startWithWindows
  settings.onChange((s) => {
    background.set(s.keepRunning)
    if (s.startWithWindows !== lastStart) {
      lastStart = s.startWithWindows
      setStartWithWindows(s.startWithWindows)
    }
    mainWindow?.webContents.send(IPC.settingsChanged, s)
    if (s.gpuPreference !== lastGpuPref) {
      lastGpuPref = s.gpuPreference
      void applyWindowsGpuPreference(s.gpuPreference)
    }
  })
  void applyWindowsGpuPreference(lastGpuPref)

  // Network
  raw(IPC.networkProbe, async (opts: unknown) => {
    let host: string | undefined
    if (auth.account().signedIn) {
      try {
        const t = await auth.getGssvToken()
        const region = t.regions.find((r) => r.isDefault) ?? t.regions[0]
        host = region ? new URL(region.baseUri).host : undefined
      } catch {
        host = undefined
      }
    }
    return probeNetwork(host, !!(opts as { trace?: boolean })?.trace)
  })

  // Updates
  raw(IPC.updStatus, () => updater.get())
  raw(IPC.updCheck, () => updater.check())
  raw(IPC.updDownload, () => updater.download())
  raw(IPC.updInstall, () => updater.install())
  updater.onStatus((s) => mainWindow?.webContents.send(IPC.updEvent, s))

  // Logs
  raw(IPC.logsRecent, () => recentLogs())
  // Phone companion
  handle(IPC.companionSet, async (on: unknown) => {
    // NEXUS_COMPANION_ADDR (development only): bind elsewhere, e.g. 127.0.0.1 for automated checks.
    if (on === true) return companion.start(undefined, !app.isPackaged ? process.env.NEXUS_COMPANION_ADDR : undefined)
    await companion.stop()
    return null
  })
  raw(IPC.companionInfo, () => companion.current())
  ipcMain.on(IPC.companionPush, (_e, st: unknown) => {
    if (!st || typeof st !== 'object') return
    const v = st as Record<string, unknown>
    const text = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : undefined)
    const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null)
    const stats = v.stats && typeof v.stats === 'object' ? (v.stats as Record<string, unknown>) : null
    companion.setState({
      streaming: v.streaming === true,
      consoleName: text(v.consoleName, 80),
      title: text(v.title, 120),
      titleId: typeof v.titleId === 'string' && /^\d{1,12}$/.test(v.titleId) ? v.titleId : undefined,
      art: typeof v.art === 'string' && /^https:\/\/[^\s"']+$/.test(v.art) ? v.art.slice(0, 1000) : undefined,
      startedAt: num(v.startedAt) ?? undefined,
      stats: stats ? { rttMs: num(stats.rttMs), fps: num(stats.fps) ?? 0, resolution: text(stats.resolution, 20) ?? '', bitrateKbps: num(stats.bitrateKbps) ?? 0, lossPct: num(stats.lossPct) ?? 0, stability: num(stats.stability) } : undefined
    })
  })
  ipcMain.on(IPC.logsWrite, (_e, level: unknown, scope: unknown, message: unknown) => {
    const lv = ['debug', 'info', 'warn', 'error'].includes(String(level)) ? (level as LogEntryForUi['level']) : 'info'
    log(lv, `ui:${String(scope).slice(0, 32)}`, String(message).slice(0, 2000))
  })
  const buildDiagnostics = async (extra: unknown) => {
    const report = {
      generated: new Date().toISOString(),
      app: { version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, os: process.getSystemVersion() },
      hardware: await hardwareInfo(settings.get().gpuPreference),
      settings: {
        ...settings.get(),
        lastConsoleId: settings.get().lastConsoleId ? '[redacted]' : null,
        favoriteConsoleId: settings.get().favoriteConsoleId ? '[redacted]' : null,
        network: { ...settings.get().network, iceServers: settings.get().network.iceServers.map((s) => ({ urls: s.urls })) }
      },
      sessions: history.list().slice(0, 10).map((s) => ({ ...s, consoleId: '[redacted]', consoleName: '[redacted]' })),
      renderer: extra,
      logs: recentLogs()
    }
    return redactValue(report) as Record<string, unknown>
  }
  handle(IPC.logsExport, async (extra: unknown) => {
    const content = JSON.stringify(await buildDiagnostics(extra), null, 2)
    const r = await dialog.showSaveDialog(mainWindow!, {
      defaultPath: path.join(app.getPath('documents'), `nexus-diagnostics-${Date.now()}.json`),
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (r.canceled || !r.filePath) return null
    fs.writeFileSync(r.filePath, content, 'utf8')
    return r.filePath
  })
  // Report a problem: the diagnostics file is saved (no dialog) and shown in File Explorer, and a
  // pre-filled GitHub issue link is returned for the user to review before posting.
  handle(IPC.logsReportProblem, async (description: unknown, extra: unknown) => {
    const text = isStr(description, 4000) ? description : ''
    const report = await buildDiagnostics(extra)
    const dir = path.join(app.getPath('documents'), 'Arnav Xbox Streaming', 'Reports')
    fs.mkdirSync(dir, { recursive: true })
    const name = `report-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`
    const file = path.join(dir, name)
    fs.writeFileSync(file, JSON.stringify({ description: redactString(text), ...report }, null, 2), 'utf8')
    if (!captureMode()) shell.showItemInFolder(file)
    return { file, url: issueUrl(text, report as never, name) }
  })
}

/** Development capture runs never open the browser or Explorer; they record what would open. */
function captureMode(): boolean {
  return !app.isPackaged && !!process.env.NEXUS_CAPTURE
}

// ---------------------------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------------------------
app.on('second-instance', (_e, argv) => {
  const action = parseLaunchAction(argv)
  if (action) {
    if (mainWindow && !mainWindow.webContents.isLoading()) mainWindow.webContents.send(IPC.launchAction, action)
    else pendingLaunchAction = action
  }
  // Opening the app again (also while it waits in the tray) brings the window back.
  if (mainWindow) background.show()
})

app.whenReady().then(() => {
  mlog.info(`Arnav Xbox Streaming ${app.getVersion()} starting (Electron ${process.versions.electron}, GPU preference ${initial.gpuPreference})`)
  updater = new Updater()
  // No application menu: its default accelerators (Ctrl+W close, Ctrl+R reload, Ctrl+M minimise…)
  // would fire while a player holds Ctrl for crouch in keyboard & mouse play.
  Menu.setApplicationMenu(null)

  // Permissions: microphone (voice chat), fullscreen and pointer lock (keyboard & mouse play); everything else denied.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(['media', 'fullscreen', 'pointerLock', 'clipboard-sanitized-write'].includes(permission)))
  session.fromPartition('nexus-auth').setPermissionRequestHandler((_wc, _p, cb) => cb(false))

  protocol.handle('nexus-capture', serveCapture)
  protocol.handle('nexus-brand', async (req) => {
    const name = decodeURIComponent(new URL(req.url).pathname.replace(/^\//, ''))
    // Only known slot names and image types; no paths, no traversal.
    if (!BRAND_FILE.test(name)) return new Response(null, { status: 404 })
    const file = path.join(brandDir(), name)
    if (!fs.existsSync(file)) return new Response(null, { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
  if (!app.isPackaged && process.env.NEXUS_PROBE_IN) return void devProbe(auth)
  registerIpc()
  if (!app.isPackaged && process.env.NEXUS_DEMO === '1') installDemoData(ipcMain, { authGet: IPC.authGet, consolesList: IPC.consolesList, sessionHistory: IPC.sessionHistory, sessionStart: IPC.sessionStart, titlesRecent: IPC.titlesRecent, titlesNowPlaying: IPC.titlesNowPlaying, titlesFeatures: IPC.titlesFeatures, xboxStatus: IPC.xboxStatus, friendsList: IPC.friendsList, friendsGames: IPC.friendsGames, titlesLookup: IPC.titlesLookup, titlesAchievements: IPC.titlesAchievements, consolesLaunch: IPC.consolesLaunch, profileGet: IPC.profileGet, consolesInstalled: IPC.consolesInstalled, storeProducts: IPC.storeProducts, messagesInbox: IPC.messagesInbox })
  createWindow()
  background.set(settings.get().keepRunning)
  if (settings.get().companion.on) companion.start().catch((e) => mlog.warn(`Phone companion not started: ${String(e)}`))
  setStartWithWindows(settings.get().startWithWindows)

  for (const ev of ['suspend', 'resume', 'lock-screen', 'unlock-screen'] as const) {
    powerMonitor.on(ev as 'suspend', () => {
      mlog.info(`Power event: ${ev}`)
      mainWindow?.webContents.send(IPC.powerEvent, ev)
    })
  }

  app.on('child-process-gone', (_e, d) => mlog.warn(`Child process gone: ${d.type} (${d.reason})`))

  if (settings.get().autoCheckUpdates) setTimeout(() => void updater.check(), 8000)

  // Friend notifications (Settings › General); never while streaming or when the app is in front.
  if (process.env.NEXUS_DEMO !== '1')
    watchFriends({
      load: () => xhome.friends(true),
      mode: () => settings.get().friendAlerts,
      signedIn: () => auth.account().signedIn,
      streaming: () => xhome.hasActiveSession(),
      window: () => mainWindow,
      onOpen: (xuid) => {
        if (!mainWindow) return
        if (mainWindow.isMinimized()) mainWindow.restore()
        mainWindow.show()
        mainWindow.focus()
        mainWindow.webContents.send(IPC.friendsOpen, xuid)
      }
    })
})

let quitting = false
app.on('before-quit', (e) => {
  endNetMode()
  if (quitting) return
  quitting = true
  e.preventDefault()
  // End any live session so the console is released immediately, but never hang on exit.
  closeAllClips()
  void Promise.race([xhome.stopAll(), new Promise((r) => setTimeout(r, 2500))]).finally(() => {
    closeLog()
    app.quit()
  })
})

app.on('window-all-closed', () => app.quit())

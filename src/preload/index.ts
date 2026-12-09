import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type NexusApi } from '../shared/ipc'

const invoke = <T>(ch: string, ...args: unknown[]) => ipcRenderer.invoke(ch, ...args) as Promise<T>

function subscribe<T>(ch: string, cb: (v: T) => void): () => void {
  const fn = (_e: IpcRendererEvent, v: T) => cb(v)
  ipcRenderer.on(ch, fn)
  return () => ipcRenderer.removeListener(ch, fn)
}

const api: NexusApi = {
  app: {
    info: () => invoke(IPC.appInfo),
    openExternal: (url) => invoke(IPC.openExternal, url),
    setFullscreen: (on) => invoke(IPC.setFullscreen, on),
    setMiniPlayer: (on) => invoke(IPC.setMiniPlayer, on),
    imageData: (url, size) => invoke(IPC.imageData, url, size),
    xboxStatus: (force) => invoke(IPC.xboxStatus, force),
    setZoom: (factor) => invoke(IPC.setZoom, factor),
    setJumpList: (list) => invoke(IPC.setJumpList, list),
    takeLaunchAction: () => invoke(IPC.takeLaunchAction),
    onLaunchAction: (cb) => subscribe(IPC.launchAction, cb),
    isFullscreen: () => invoke(IPC.isFullscreen),
    onFullscreenChange: (cb) => subscribe(IPC.fullscreenChanged, cb),
    onPowerEvent: (cb) => subscribe(IPC.powerEvent, cb),
    relaunch: () => invoke(IPC.relaunch),
    deleteAllData: () => invoke(IPC.deleteAllData),
    saveScreenshot: (b64, title) => invoke(IPC.saveScreenshot, b64, title),
    exportFile: (name, content) => invoke(IPC.exportFile, name, content),
    importFile: () => invoke(IPC.importFile),
    hardware: () => invoke(IPC.hardware),
    openBrandFolder: () => invoke(IPC.openBrandFolder)
  },
  auth: {
    getAccount: () => invoke(IPC.authGet),
    signInBrowser: () => invoke(IPC.authSignInBrowser),
    signInDeviceCode: () => invoke(IPC.authSignInDeviceCode),
    cancelSignIn: () => invoke(IPC.authCancel),
    signOut: () => invoke(IPC.authSignOut),
    onEvent: (cb) => subscribe(IPC.authEvent, cb)
  },
  consoles: {
    list: (force) => invoke(IPC.consolesList, force),
    power: (id, cmd) => invoke(IPC.consolesPower, id, cmd),
    launch: (id, productId) => invoke(IPC.consolesLaunch, id, productId),
    installed: (id) => invoke(IPC.consolesInstalled, id)
  },
  friends: {
    list: (force) => invoke(IPC.friendsList, force),
    games: (xuid) => invoke(IPC.friendsGames, xuid),
    onOpen: (cb) => subscribe(IPC.friendsOpen, cb)
  },
  messages: {
    inbox: (force) => invoke(IPC.messagesInbox, force)
  },
  companion: {
    setEnabled: (on) => invoke(IPC.companionSet, on),
    info: () => invoke(IPC.companionInfo),
    push: (state) => ipcRenderer.send(IPC.companionPush, state)
  },
  profile: {
    get: (force) => invoke(IPC.profileGet, force)
  },
  store: {
    products: (ids) => invoke(IPC.storeProducts, ids)
  },
  netmode: {
    begin: () => invoke(IPC.netmodeBegin),
    end: () => invoke(IPC.netmodeEnd)
  },
  backup: {
    export: (opts) => invoke(IPC.backupExport, opts),
    inspect: () => invoke(IPC.backupInspect),
    apply: (opts) => invoke(IPC.backupApply, opts)
  },
  controllers: {
    batteries: () => invoke(IPC.batteriesGet),
    onBatteries: (cb) => subscribe(IPC.batteriesChanged, cb)
  },
  titles: {
    recent: (force) => invoke(IPC.titlesRecent, force),
    nowPlaying: () => invoke(IPC.titlesNowPlaying),
    features: (id) => invoke(IPC.titlesFeatures, id),
    lookup: (id) => invoke(IPC.titlesLookup, id),
    achievements: (id, force) => invoke(IPC.titlesAchievements, id, force),
    color: (url) => invoke(IPC.titlesColor, url)
  },
  captures: {
    list: () => invoke(IPC.capList),
    remove: (name) => invoke(IPC.capRemove, name),
    reveal: (name) => invoke(IPC.capReveal, name),
    copy: (name) => invoke(IPC.capCopy, name),
    clipBegin: (ext, title) => invoke(IPC.clipBegin, ext, title),
    clipChunk: (id, chunk) => ipcRenderer.send(IPC.clipChunk, id, chunk),
    clipEnd: (id) => invoke(IPC.clipEnd, id)
  },
  session: {
    start: (opts) => invoke(IPC.sessionStart, opts),
    waitProvisioned: (id) => invoke(IPC.sessionWait, id),
    exchangeSdp: (id, sdp) => invoke(IPC.sessionSdp, id, sdp),
    exchangeIce: (id, c) => invoke(IPC.sessionIce, id, c),
    keepalive: (id) => invoke(IPC.sessionKeepalive, id),
    stop: (id) => invoke(IPC.sessionStop, id),
    record: (rec) => invoke(IPC.sessionRecord, rec),
    history: () => invoke(IPC.sessionHistory),
    clearHistory: () => invoke(IPC.sessionClearHistory)
  },
  settings: {
    get: () => invoke(IPC.settingsGet),
    set: (s) => invoke(IPC.settingsSet, s),
    onChange: (cb) => subscribe(IPC.settingsChanged, cb)
  },
  network: {
    probe: (opts) => invoke(IPC.networkProbe, opts)
  },
  updates: {
    status: () => invoke(IPC.updStatus),
    check: () => invoke(IPC.updCheck),
    download: () => invoke(IPC.updDownload),
    install: () => invoke(IPC.updInstall),
    onStatus: (cb) => subscribe(IPC.updEvent, cb)
  },
  logs: {
    recent: () => invoke(IPC.logsRecent),
    write: (level, scope, message) => ipcRenderer.send(IPC.logsWrite, level, scope, message),
    exportReport: (extra) => invoke(IPC.logsExport, extra),
    reportProblem: (description, extra) => invoke(IPC.logsReportProblem, description, extra)
  }
}

contextBridge.exposeInMainWorld('nexus', api)

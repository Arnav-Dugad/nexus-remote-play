import type {
  AccountInfo,
  NowPlaying,
  XboxStatusInfo,
  GameFeature,
  CaptureFile,
  AchievementSummary,
  BackupSummary,
  FriendInfo,
  MessageInbox,
  CompanionState,
  GameDetails,
  InstalledApp,
  NetModeStatus,
  PadBattery,
  PlayerProfile,
  TitleInfo,
  ConsoleInfo,
  HardwareInfo,
  LogEntryForUi,
  NetworkProbeResult,
  PowerCommand,
  ProvisionState,
  RemoteIceCandidate,
  SdpAnswer,
  SessionHandle,
  SessionRecord,
  Settings,
  StartSessionOptions,
  UpdateStatus
} from './types'

/** Result envelope so the renderer receives structured, user-safe errors instead of rejected promises. */
export type IpcResult<T> = { ok: true; value: T } | { ok: false; error: { code: string; message: string; status?: number } }

export interface DeviceCodePrompt {
  userCode: string
  verificationUri: string
  expiresInSec: number
}

export interface AuthEvent {
  type: 'status' | 'device-code' | 'error'
  account?: AccountInfo
  deviceCode?: DeviceCodePrompt
  message?: string
}

/** API exposed to the renderer through the preload bridge as `window.nexus`. */
export interface NexusApi {
  app: {
    info(): Promise<{ version: string; platform: string; electron: string; chrome: string; userData: string; isPackaged: boolean; demo?: boolean }>
    openExternal(url: string): Promise<void>
    setFullscreen(on: boolean): Promise<void>
    /** Mini player on or off; resolves to whether it is on. */
    setMiniPlayer(on: boolean): Promise<boolean>
    /** An Xbox or Store image as a data: URL (for drawing on a canvas), or null. */
    imageData(url: string, size?: number): Promise<string | null>
    /** Xbox Live's own service status. */
    xboxStatus(force?: boolean): Promise<IpcResult<XboxStatusInfo>>
    setZoom(factor: number): Promise<void>
    /** Updates the taskbar jump list with one "Play on" task per console. */
    setJumpList(consoles: { serverId: string; name: string }[]): Promise<void>
    /** An action from the taskbar jump list ("play:<serverId>" or "page:<route>") waiting since launch, if any. */
    takeLaunchAction(): Promise<string | null>
    onLaunchAction(cb: (action: string) => void): () => void
    isFullscreen(): Promise<boolean>
    onFullscreenChange(cb: (on: boolean) => void): () => void
    onPowerEvent(cb: (e: 'suspend' | 'resume' | 'lock-screen' | 'unlock-screen') => void): () => void
    relaunch(): Promise<void>
    deleteAllData(): Promise<IpcResult<void>>
    saveScreenshot(pngBase64: string, title?: string | null): Promise<IpcResult<string>>
    exportFile(defaultName: string, content: string): Promise<IpcResult<string | null>>
    importFile(): Promise<IpcResult<string | null>>
    hardware(): Promise<HardwareInfo>
    openBrandFolder(): Promise<void>
  }
  auth: {
    getAccount(): Promise<AccountInfo>
    signInBrowser(): Promise<IpcResult<AccountInfo>>
    signInDeviceCode(): Promise<IpcResult<AccountInfo>>
    cancelSignIn(): Promise<void>
    signOut(): Promise<void>
    onEvent(cb: (e: AuthEvent) => void): () => void
  }
  consoles: {
    list(force?: boolean): Promise<IpcResult<ConsoleInfo[]>>
    power(serverId: string, command: PowerCommand): Promise<IpcResult<void>>
    launch(serverId: string, productId: string): Promise<IpcResult<void>>
    installed(serverId: string): Promise<IpcResult<InstalledApp[]>>
  }
  controllers: {
    batteries(): Promise<PadBattery[]>
    onBatteries(cb: (list: PadBattery[]) => void): () => void
  }
  netmode: {
    begin(): Promise<NetModeStatus>
    end(): Promise<void>
  }
  store: {
    /** Public Store details for up to 60 product IDs, keyed by product ID. */
    products(ids: string[]): Promise<IpcResult<Record<string, GameDetails>>>
  }
  backup: {
    /** Saves the whole setup to a file the user picks; returns its path, or null if cancelled. */
    export(opts: { images: boolean; history: boolean }): Promise<IpcResult<string | null>>
    /** Lets the user pick a setup file and returns what it contains (nothing is changed yet). */
    inspect(): Promise<IpcResult<BackupSummary | null>>
    /** Applies the inspected file. */
    apply(opts: { images: boolean; history: boolean }): Promise<IpcResult<{ images: number; sessions: number }>>
  }
  profile: {
    get(force?: boolean): Promise<IpcResult<PlayerProfile>>
  }
  friends: {
    list(force?: boolean): Promise<IpcResult<FriendInfo[]>>
    /** A friend's recently played games with their achievement progress. */
    games(xuid: string): Promise<IpcResult<TitleInfo[]>>
    /** A friend notification was clicked: show that friend. */
    onOpen(cb: (xuid: string) => void): () => void
  }
  /** Phone companion (read-only second screen on the home network). */
  companion: {
    /** Starts or stops it; resolves to its address (with key) when on. */
    setEnabled(on: boolean): Promise<IpcResult<{ url: string; address: string; port: number } | null>>
    info(): Promise<{ url: string; address: string; port: number } | null>
    push(state: CompanionState): void
  }
  /** Xbox messages, read-only: newest message of each conversation. */
  messages: {
    inbox(force?: boolean): Promise<IpcResult<MessageInbox>>
  }
  titles: {
    recent(force?: boolean): Promise<IpcResult<TitleInfo[]>>
    /** Games running on the user's consoles right now. */
    nowPlaying(): Promise<IpcResult<NowPlaying[]>>
    /** What a game supports on Xbox (4K, HDR, 120 fps, multiplayer…). */
    features(titleId: string): Promise<IpcResult<GameFeature[]>>
    lookup(titleId: string): Promise<IpcResult<TitleInfo | null>>
    achievements(titleId: string, force?: boolean): Promise<IpcResult<AchievementSummary>>
    /** The game's theme colour, taken from its box art. */
    color(imageUrl: string): Promise<string | null>
  }
  captures: {
    list(): Promise<CaptureFile[]>
    remove(name: string): Promise<IpcResult<void>>
    reveal(name: string | null): Promise<void>
    copy(name: string): Promise<boolean>
    clipBegin(ext: 'mp4' | 'webm', title?: string | null): Promise<string>
    clipChunk(id: string, chunk: Uint8Array): void
    clipEnd(id: string): Promise<string | null>
  }
  session: {
    start(opts: StartSessionOptions): Promise<IpcResult<SessionHandle>>
    waitProvisioned(sessionId: string): Promise<IpcResult<ProvisionState>>
    exchangeSdp(sessionId: string, sdp: string): Promise<IpcResult<SdpAnswer>>
    exchangeIce(sessionId: string, candidates: RemoteIceCandidate[]): Promise<IpcResult<RemoteIceCandidate[]>>
    keepalive(sessionId: string): Promise<IpcResult<void>>
    stop(sessionId: string): Promise<IpcResult<void>>
    record(rec: SessionRecord): Promise<void>
    history(): Promise<SessionRecord[]>
    clearHistory(): Promise<void>
  }
  settings: {
    get(): Promise<Settings>
    set(next: Settings): Promise<Settings>
    onChange(cb: (s: Settings) => void): () => void
  }
  network: {
    probe(opts: { trace: boolean }): Promise<NetworkProbeResult>
  }
  updates: {
    status(): Promise<UpdateStatus>
    check(): Promise<UpdateStatus>
    download(): Promise<void>
    install(): Promise<void>
    onStatus(cb: (s: UpdateStatus) => void): () => void
  }
  logs: {
    recent(): Promise<LogEntryForUi[]>
    write(level: LogEntryForUi['level'], scope: string, message: string): void
    exportReport(extra: Record<string, unknown>): Promise<IpcResult<string | null>>
    /** Saves a diagnostics file (shown in Explorer) and returns a pre-filled GitHub issue link. */
    reportProblem(description: string, extra: Record<string, unknown>): Promise<IpcResult<{ file: string; url: string }>>
  }
}

export const IPC = {
  appInfo: 'app:info',
  openExternal: 'app:openExternal',
  setFullscreen: 'app:setFullscreen',
  setMiniPlayer: 'app:setMiniPlayer',
  imageData: 'app:imageData',
  xboxStatus: 'app:xboxStatus',
  setZoom: 'app:setZoom',
  setJumpList: 'app:setJumpList',
  takeLaunchAction: 'app:takeLaunchAction',
  launchAction: 'app:launchAction',
  isFullscreen: 'app:isFullscreen',
  fullscreenChanged: 'app:fullscreenChanged',
  powerEvent: 'app:powerEvent',
  relaunch: 'app:relaunch',
  deleteAllData: 'app:deleteAllData',
  saveScreenshot: 'app:saveScreenshot',
  exportFile: 'app:exportFile',
  importFile: 'app:importFile',
  hardware: 'app:hardware',
  openBrandFolder: 'app:openBrandFolder',
  authGet: 'auth:get',
  authSignInBrowser: 'auth:signInBrowser',
  authSignInDeviceCode: 'auth:signInDeviceCode',
  authCancel: 'auth:cancel',
  authSignOut: 'auth:signOut',
  authEvent: 'auth:event',
  consolesList: 'consoles:list',
  consolesPower: 'consoles:power',
  consolesLaunch: 'consoles:launch',
  consolesInstalled: 'consoles:installed',
  storeProducts: 'store:products',
  netmodeBegin: 'netmode:begin',
  netmodeEnd: 'netmode:end',
  titlesRecent: 'titles:recent',
  titlesNowPlaying: 'titles:nowPlaying',
  titlesFeatures: 'titles:features',
  friendsList: 'friends:list',
  friendsGames: 'friends:games',
  friendsOpen: 'friends:open',
  messagesInbox: 'messages:inbox',
  companionSet: 'companion:set',
  companionInfo: 'companion:info',
  companionPush: 'companion:push',
  profileGet: 'profile:get',
  batteriesGet: 'controllers:batteries',
  backupExport: 'backup:export',
  backupInspect: 'backup:inspect',
  backupApply: 'backup:apply',
  batteriesChanged: 'controllers:batteriesChanged',
  titlesLookup: 'titles:lookup',
  titlesAchievements: 'titles:achievements',
  titlesColor: 'titles:color',
  capList: 'captures:list',
  capRemove: 'captures:remove',
  capReveal: 'captures:reveal',
  capCopy: 'captures:copy',
  clipBegin: 'captures:clipBegin',
  clipChunk: 'captures:clipChunk',
  clipEnd: 'captures:clipEnd',
  sessionStart: 'session:start',
  sessionWait: 'session:wait',
  sessionSdp: 'session:sdp',
  sessionIce: 'session:ice',
  sessionKeepalive: 'session:keepalive',
  sessionStop: 'session:stop',
  sessionRecord: 'session:record',
  sessionHistory: 'session:history',
  sessionClearHistory: 'session:clearHistory',
  settingsGet: 'settings:get',
  settingsSet: 'settings:set',
  settingsChanged: 'settings:changed',
  networkProbe: 'network:probe',
  updStatus: 'updates:status',
  updCheck: 'updates:check',
  updDownload: 'updates:download',
  updInstall: 'updates:install',
  updEvent: 'updates:event',
  logsRecent: 'logs:recent',
  logsWrite: 'logs:write',
  logsReportProblem: 'logs:reportProblem',
  logsExport: 'logs:export'
} as const

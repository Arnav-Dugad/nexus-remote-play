import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getProfile } from '../../../shared/profiles'
import type { AccountInfo, ConsoleInfo, HardwareInfo, NetworkProbeResult, SessionRecord, Settings, StreamProfile, TitleInfo, UpdateStatus } from '../../../shared/types'
import type { DeviceCodePrompt } from '../../../shared/ipc'
import { nx } from './bridge'
import { allProfiles } from '../../../shared/profiles'
import { networkKey } from './network'
import { peek, remember, setCacheScope } from './swr'

/** Enough to open a game page: from recently played, the console library or search. */
export interface GameRef {
  name: string
  /** The page to return to. */
  from?: Route
  titleId?: string
  productId?: string
  image?: string
}

export type Route = 'home' | 'consoles' | 'controls' | 'captures' | 'profile' | 'friends' | 'library' | 'game' | 'studio' | 'network' | 'settings' | 'stream' | 'onboarding'

export interface Toast {
  id: number
  title: string
  body?: string
  tone?: 'info' | 'ok' | 'warn' | 'danger'
  /** Toasts with the same key replace each other instead of stacking. */
  key?: string
  /** Shown during a stream too: only for direct answers to something the player just did. */
  stream?: boolean
}

interface Store {
  ready: boolean
  account: AccountInfo
  settings: Settings
  profile: StreamProfile
  consoles: ConsoleInfo[]
  consolesLoading: boolean
  consolesError: string | null
  update: UpdateStatus
  hardware: HardwareInfo | null
  probe: NetworkProbeResult | null
  probing: boolean
  history: SessionRecord[]
  route: Route
  settingsSection: string
  streamTarget: ConsoleInfo | null
  /** The game the stream was started for (from a game tile or search), shown while connecting. */
  streamGame: TitleInfo | null
  /** The game whose page is open. */
  game: GameRef | null
  setGame: (g: GameRef | null) => void
  /** Private key of the current network ('ethernet' or a hashed Wi-Fi name), null when unknown. */
  netKey: string | null
  deviceCode: DeviceCodePrompt | null
  fullscreen: boolean
  toasts: Toast[]
  /** The session that just ended, shown as a summary on Home until dismissed. */
  lastSession: SessionRecord | null
  setLastSession: (r: SessionRecord | null) => void
  paletteOpen: boolean
  setPaletteOpen: (v: boolean) => void
  navigate: (r: Route, opts?: { section?: string }) => void
  saveSettings: (fn: (s: Settings) => Settings) => Promise<Settings>
  refreshConsoles: (force?: boolean, silent?: boolean) => Promise<void>
  runProbe: (trace?: boolean) => Promise<NetworkProbeResult>
  refreshHistory: () => Promise<void>
  startStream: (c: ConsoleInfo, game?: TitleInfo | null) => void
  toast: (t: Omit<Toast, 'id'>) => void
  dismissToast: (id: number) => void
  setDeviceCode: (d: DeviceCodePrompt | null) => void
}

const Ctx = createContext<Store | null>(null)

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('Store missing')
  return s
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [account, setAccount] = useState<AccountInfo>({ signedIn: false })
  const [settings, setSettings] = useState<Settings | null>(null)
  const [consoles, setConsoles] = useState<ConsoleInfo[]>([])
  const [consolesLoading, setConsolesLoading] = useState(false)
  const [consolesError, setConsolesError] = useState<string | null>(null)
  const [update, setUpdate] = useState<UpdateStatus>({ state: 'idle' })
  const [hardware, setHardware] = useState<HardwareInfo | null>(null)
  const [probe, setProbe] = useState<NetworkProbeResult | null>(null)
  const [probing, setProbing] = useState(false)
  const [history, setHistory] = useState<SessionRecord[]>([])
  const [route, setRoute] = useState<Route>('home')
  const [settingsSection, setSettingsSection] = useState('general')
  const [streamTarget, setStreamTarget] = useState<ConsoleInfo | null>(null)
  const [streamGame, setStreamGame] = useState<TitleInfo | null>(null)
  const [game, setGame] = useState<GameRef | null>(null)
  const [deviceCode, setDeviceCode] = useState<DeviceCodePrompt | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [lastSession, setLastSession] = useState<SessionRecord | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const toastId = useRef(0)

  // While streaming, only the game is on screen: everything else waits silently (and is dropped).
  const routeRef = useRef<Route>('home')
  routeRef.current = route
  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    if (routeRef.current === 'stream' && !t.stream) return
    const id = ++toastId.current
    setToasts((x) => [...x.filter((y) => !t.key || y.key !== t.key).slice(-3), { ...t, id }])
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), t.tone === 'danger' ? 9000 : t.key ? 2500 : 5500)
  }, [])

  // Entering a stream clears whatever was on screen (the connecting screen says what is opening).
  useEffect(() => {
    if (route === 'stream') setToasts((x) => x.filter((t) => t.stream))
  }, [route])

  const dismissToast = useCallback((id: number) => setToasts((x) => x.filter((y) => y.id !== id)), [])

  useEffect(() => {
    void (async () => {
      const [s, a, u, h, fs] = await Promise.all([nx().settings.get(), nx().auth.getAccount(), nx().updates.status(), nx().session.history(), nx().app.isFullscreen()])
      setSettings(s)
      setCacheScope(a.signedIn ? a.xuid : undefined)
      setAccount(a)
      setUpdate(u)
      setHistory(h)
      setRoute(s.onboardingComplete ? 'home' : 'onboarding')
      setFullscreen(fs)
      setReady(true)
      void nx().app.hardware().then(setHardware)
    })()
    const offs = [
      nx().settings.onChange(setSettings),
      nx().auth.onEvent((e) => {
        if (e.account) {
          setCacheScope(e.account.signedIn ? e.account.xuid : undefined)
          setAccount(e.account)
        }
        if (e.type === 'device-code' && e.deviceCode) setDeviceCode(e.deviceCode)
        if (e.type === 'status') setDeviceCode(null)
      }),
      nx().updates.onStatus((s) => {
        setUpdate(s)
        if (s.state === 'downloaded') toast({ title: `Update ${s.version} ready`, body: 'It will be installed the next time Arnav Xbox Streaming restarts.', tone: 'ok' })
      }),
      nx().app.onFullscreenChange(setFullscreen)
    ]
    return () => offs.forEach((o) => o())
  }, [toast])

  // Reduced motion preference
  useEffect(() => {
    if (!settings) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const apply = () => {
      const on = settings.reducedMotion === 'on' || (settings.reducedMotion === 'system' && mq.matches)
      document.documentElement.dataset.reducedMotion = String(on)
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [settings])

  const saveSettings = useCallback(async (fn: (s: Settings) => Settings) => {
    const current = await nx().settings.get()
    const next = await nx().settings.set(fn(structuredClone(current)))
    setSettings(next)
    return next
  }, [])

  const refreshConsoles = useCallback(async (force = false, silent = false) => {
    // Silent refreshes (background polling) never show loading states or replace data with an error.
    if (!silent) {
      setConsolesLoading(true)
      setConsolesError(null)
    }
    const r = await nx().consoles.list(force)
    if (r.ok) {
      setConsoles(r.value)
      remember('consoles', r.value)
    }
    else if (!silent) setConsolesError(r.error.message)
    if (!silent) setConsolesLoading(false)
  }, [])

  useEffect(() => {
    if (account.signedIn) {
      // Last known consoles draw at once (status shows as checking until the fresh answer).
      const cached = peek<ConsoleInfo[]>('consoles')
      if (cached?.length) setConsoles(cached)
      void refreshConsoles()
    } else setConsoles([])
  }, [account.signedIn, refreshConsoles])

  const runProbe = useCallback(async (trace = false) => {
    setProbing(true)
    try {
      const p = await nx().network.probe({ trace })
      setProbe(p)
      return p
    } finally {
      setProbing(false)
    }
  }, [])

  const refreshHistory = useCallback(async () => setHistory(await nx().session.history()), [])

  const navigate = useCallback((r: Route, opts?: { section?: string }) => {
    if (opts?.section) setSettingsSection(opts.section)
    setRoute(r)
  }, [])

  // The private key of the network this PC is on, for automatic per-network profiles.
  const [netKey, setNetKey] = useState<string | null>(null)
  useEffect(() => {
    void networkKey(probe).then(setNetKey)
  }, [probe])

  const startStream = useCallback(
    (c: ConsoleInfo, game: TitleInfo | null = null) => {
      void (async () => {
        // A profile chosen for this network is switched in before the stream starts.
        const cur = await nx().settings.get()
        const auto = netKey ? cur.networkProfiles[netKey] : undefined
        if (auto && auto !== cur.activeProfileId && allProfiles(cur.customProfiles).some((p) => p.id === auto)) {
          await saveSettings((s) => ({ ...s, activeProfileId: auto }))
          toast({ title: `${allProfiles(cur.customProfiles).find((p) => p.id === auto)?.name} profile`, body: 'Chosen for this network.', key: 'net-profile' })
        }
        setStreamTarget(c)
        setStreamGame(game)
        setRoute('stream')
        void saveSettings((s) => ({ ...s, lastConsoleId: c.serverId }))
      })()
    },
    [saveSettings, netKey, toast]
  )

  const value = useMemo<Store | null>(() => {
    if (!settings) return null
    return {
      ready,
      account,
      settings,
      profile: getProfile(settings.activeProfileId, settings.customProfiles),
      consoles,
      consolesLoading,
      consolesError,
      update,
      hardware,
      probe,
      probing,
      history,
      route,
      settingsSection,
      streamTarget,
      streamGame,
      game,
      setGame,
      netKey,
      deviceCode,
      fullscreen,
      toasts,
      lastSession,
      setLastSession,
      paletteOpen,
      setPaletteOpen,
      navigate,
      saveSettings,
      refreshConsoles,
      runProbe,
      refreshHistory,
      startStream,
      toast,
      dismissToast,
      setDeviceCode
    }
  }, [ready, account, settings, consoles, consolesLoading, consolesError, update, hardware, probe, probing, history, route, settingsSection, streamTarget, streamGame, game, netKey, deviceCode, fullscreen, toasts, lastSession, paletteOpen, navigate, saveSettings, refreshConsoles, runProbe, refreshHistory, startStream, toast, dismissToast])

  if (!value) return <Splash />
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** Console list ordered with the favourite first, then the last used, then by power state. */
export function orderedConsoles(list: ConsoleInfo[], settings: Settings): ConsoleInfo[] {
  const score = (c: ConsoleInfo) =>
    (c.serverId === settings.favoriteConsoleId ? 100 : 0) + (c.serverId === settings.lastConsoleId ? 50 : 0) + (c.powerState === 'On' ? 10 : c.powerState === 'ConnectedStandby' ? 5 : 0)
  return [...list].sort((a, b) => score(b) - score(a))
}

export function primaryConsole(list: ConsoleInfo[], settings: Settings): ConsoleInfo | null {
  return orderedConsoles(list, settings)[0] ?? null
}

export function powerLabel(state: string): { label: string; tone: 'ok' | 'warn' | 'danger' | '' } {
  switch (state) {
    case 'On':
      return { label: 'Online', tone: 'ok' }
    case 'ConnectedStandby':
      return { label: 'Sleep', tone: 'warn' }
    case 'Off':
      return { label: 'Off', tone: 'danger' }
    default:
      return { label: 'Status unknown', tone: '' }
  }
}

export function consoleTypeLabel(t: string): string {
  const map: Record<string, string> = {
    XboxSeriesX: 'Xbox Series X',
    XboxSeriesS: 'Xbox Series S',
    XboxOne: 'Xbox One',
    XboxOneS: 'Xbox One S',
    XboxOneX: 'Xbox One X'
  }
  return map[t] ?? t
}

/** The start-up screen, identical to the one in index.html so nothing flickers while loading. */
function Splash() {
  return (
    <div className="nx-splash" aria-label="Arnav Xbox Streaming is starting" role="status">
      <svg width="56" height="56" viewBox="0 0 32 32" aria-hidden="true">
        <rect x="1" y="1" width="30" height="30" rx="8" fill="#0f1a14" stroke="#2fb872" strokeOpacity="0.45" />
        <path d="M9 9l5.2 5.2M23 9l-5.2 5.2M9 23l5.2-5.2M23 23l-5.2-5.2" stroke="#2fb872" strokeWidth="2.6" strokeLinecap="round" />
        <rect x="13" y="13" width="6" height="6" rx="1.6" fill="#f2f5f3" />
      </svg>
    </div>
  )
}

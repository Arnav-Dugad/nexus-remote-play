import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { listAudioDevices } from '../../../engine/audio/audioController'
import type { ConnectedPad } from '../../../engine/input/inputManager'
import { StreamSession, type SessionState } from '../../../engine/streamSession'
import { allProfiles } from '../../../shared/profiles'
import type { AchievementSummary, AdaptiveDecision, KbmLayout, NetModeStatus, StreamStatsSnapshot, TitleInfo, UserFacingError } from '../../../shared/types'
import { ConsoleVisual, consoleKind, useBrandAsset } from '../components/Artwork'
import { Icon, type IconName } from '../components/Icon'
import { PerformanceOverlay } from '../components/PerformanceOverlay'
import { Callout, Modal, Segmented, Select, Slider, Switch } from '../components/ui'
import { KeyGuide, keyLabel } from '../components/KeyGuide'
import { KBM_LAYOUTS } from '../../../shared/settings'
import { autoTransport, isDemo, nx, uiLog } from '../lib/bridge'
import { streamingIssues, useRecentTitles, useXboxStatus } from '../lib/xbl'
import { clearBaselines, noteBaseline, sessionBaselines } from '../lib/sessionUnlocks'
import { achievementView, formatRarity, rarityTier } from '../lib/achievements'
import { useStore } from '../lib/store'
import { artUrl, holdTrigger } from '../lib/text'
import { ReplayBuffer, type RecorderLike } from '../lib/replayBuffer'
import { latencyBreakdown, type LatencySample, type LatencySegment } from '../lib/latency'
import { moveFocus, useGamepadNav } from '../hooks/useGamepadNav'
import { PadGlyph } from '../components/ButtonHints'
import { VirtualPad } from '../components/VirtualPad'
import { openReportProblem } from '../components/ReportProblem'
import { learn, measureDetail, recommendSharpness, usable, type FrameDetail } from '../lib/sharpness'
import { clearLowStartRetry, lowStartVerdict, takeLowStartRetry, targetHeight, type LowStartSample } from '../lib/lowStart'

const STEPS: { state: SessionState; label: string }[] = [
  { state: 'starting', label: 'Contacting Xbox Live' },
  { state: 'provisioning', label: 'Waking and preparing the console' },
  { state: 'negotiating', label: 'Negotiating stream' },
  { state: 'connecting', label: 'Connecting to the console' }
]
const log = uiLog('stream')

export function StreamScreen() {
  const store = useStore()
  const { streamTarget, settings, profile, navigate } = store
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!streamTarget) navigate('home')
  }, [streamTarget, navigate])
  if (!streamTarget) return null
  return <StreamView key={`${streamTarget.serverId}:${attempt}`} onRetry={() => setAttempt((a) => a + 1)} consoleId={streamTarget.serverId} consoleName={streamTarget.name} settingsKey={settings.activeProfileId + profile.id} />
}

function StreamView({ consoleId, consoleName, onRetry }: { consoleId: string; consoleName: string; settingsKey: string; onRetry: () => void }) {
  const store = useStore()
  const { settings, profile, hardware, probe, toast, navigate, saveSettings, refreshHistory } = store
  const container = useRef<HTMLDivElement>(null)
  const sessionRef = useRef<StreamSession | null>(null)
  const [session, setSession] = useState<StreamSession | null>(null)
  const [state, setState] = useState<SessionState>('idle')
  const [detail, setDetail] = useState<string | undefined>()
  const [error, setError] = useState<UserFacingError | null>(null)
  const [toolbar, setToolbar] = useState(true)
  const [panel, setPanel] = useState<'audio' | 'controller' | 'quality' | 'games' | 'achievements' | 'latency' | null>(null)
  const [pads, setPads] = useState<ConnectedPad[]>([])
  const [dialog, setDialog] = useState<{ id: string; title: string; text: string; buttons: string[] } | null>(null)
  const [suggestion, setSuggestion] = useState<AdaptiveDecision | null>(null)
  // Routine Adaptive Engine adjustments are silent unless the overlay is in a detailed mode.
  const verboseAdaptive = useRef(false)
  verboseAdaptive.current = settings.display.overlayLevel === 'detailed' || settings.display.overlayLevel === 'engineering'
  const [needsReconnect, setNeedsReconnect] = useState(false)
  // Low start: the console began below the requested resolution on a healthy connection (lowStart.ts).
  const [lowStart, setLowStart] = useState<number | null>(null)
  const lowStartRef = useRef<'retried' | 'prompted' | null>(null)
  const stopReason = useRef('user')
  const onRetryRef = useRef(onRetry)
  onRetryRef.current = onRetry
  const [mic, setMic] = useState(false)
  const [compare, setCompare] = useState(false)
  const [title, setTitle] = useState<string | null>(null)
  const [titleArt, setTitleArt] = useState<string | null>(null)
  const [titleId, setTitleId] = useState<string | null>(null)
  const titleRef = useRef<string | null>(null)
  const titleIdRef = useRef<string | null>(null)
  const titleArtRef = useRef<string | null>(null)
  const companionStart = useRef<number | null>(null)
  titleIdRef.current = titleId
  titleArtRef.current = titleArt
  const lastLookup = useRef<string | null>(null)
  // ----- per-game setups: switch profile and keyboard layout while a remembered game is in front -----
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const gameRef = useRef<{ id: string; name: string } | null>(null)
  const baseProfile = useRef<string | null>(null)
  const baseLayout = useRef<KbmLayout | null>(null)
  const restoreBase = useCallback(() => {
    if (baseProfile.current) {
      const id = baseProfile.current
      baseProfile.current = null
      void saveSettings((x) => ({ ...x, activeProfileId: id }))
    }
    if (baseLayout.current) {
      sessionRef.current?.input.setKbmLayout(baseLayout.current)
      baseLayout.current = null
    }
  }, [saveSettings])
  const applyGameSetup = useCallback(
    (id: string, name: string) => {
      gameRef.current = { id, name }
      const setup = settingsRef.current.perGame[id]
      if (!setup) return restoreBase()
      const known = allProfiles(settingsRef.current.customProfiles).some((p) => p.id === setup.profileId)
      if (setup.profileId && known && setup.profileId !== settingsRef.current.activeProfileId) {
        baseProfile.current ??= settingsRef.current.activeProfileId
        void saveSettings((x) => ({ ...x, activeProfileId: setup.profileId! }))
      }
      const input = sessionRef.current?.input
      if (setup.kbmLayout && input && input.kbmLayout() !== setup.kbmLayout) {
        baseLayout.current ??= input.kbmLayout()
        input.setKbmLayout(setup.kbmLayout)
      }
      toast({ title: `Your ${setup.name} setup`, body: 'Profile and keys switched for this game.', key: 'game-setup' })
    },
    [restoreBase, saveSettings, toast]
  )
  const rememberGame = useCallback(
    (on: boolean) => {
      const g = gameRef.current
      if (!g) return
      const layoutNow = sessionRef.current?.input.kbmLayout() ?? settingsRef.current.controller.kbmLayout
      void saveSettings((x) => {
        const perGame = { ...x.perGame }
        if (on) perGame[g.id] = { name: g.name, profileId: x.activeProfileId, kbmLayout: layoutNow }
        else delete perGame[g.id]
        return { ...x, perGame }
      })
      // The current profile becomes this game's; the base to return to stays whatever it was.
    },
    [saveSettings]
  )
  const applyGameRef = useRef(applyGameSetup)
  applyGameRef.current = applyGameSetup
  const restoreRef = useRef(restoreBase)
  restoreRef.current = restoreBase
  useEffect(() => () => restoreRef.current(), [])

  // ----- live quality badge -----
  const [quality, setQuality] = useState<{ w: number; h: number; fps: number } | null>(null)

  // ----- auto sharpness: judged from the picture, learned per game (lib/sharpness.ts) -----
  const [sharpAb, setSharpAb] = useState<'auto' | 'profile'>('auto')
  const [autoSharp, setAutoSharp] = useState<{ value: number; source: 'learned' | 'tuned' | 'measuring'; sessions?: number } | null>(null)
  const sharpOn = settings.autoSharpness.on && profile.settings.renderMode === 'enhanced' && profile.settings.sharpen !== 'none'
  const isStreaming = state === 'streaming'
  useEffect(() => {
    setAutoSharp(null)
    if (!sharpOn || !titleId || isHomeTitle(titleId) || !isStreaming) return
    const learned = settingsRef.current.autoSharpness.games[titleId]
    setAutoSharp(learned ? { value: learned.value, source: 'learned', sessions: learned.sessions } : { value: profile.settings.sharpness, source: 'measuring' })
    const samples: FrameDetail[] = []
    let applied = !!learned
    let saved = false
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 144
    const g = canvas.getContext('2d', { willReadFrequently: true })
    const name = title ?? 'This game'
    const tick = () => {
      const v = container.current?.querySelector('video')
      if (document.hidden || !g || !v || v.videoWidth < 256 || v.videoHeight < 144) return
      // A centre crop at the stream's own resolution (x on the 16-pixel macroblock grid).
      g.drawImage(v, Math.floor((v.videoWidth - 256) / 32) * 16, Math.floor((v.videoHeight - 144) / 2), 256, 144, 0, 0, 256, 144)
      samples.push(measureDetail(g.getImageData(0, 0, 256, 144).data, 256, 144))
      if (samples.length > 40) samples.shift()
      const rec = recommendSharpness(samples, v.videoHeight, Math.round(window.innerHeight * devicePixelRatio))
      if (rec === null) return
      if (!applied) {
        applied = true
        setAutoSharp({ value: rec, source: 'tuned' })
        log.info(`Auto sharpness for ${titleId}: ${Math.round(rec * 100)}% (stream ${v.videoWidth}x${v.videoHeight})`)
      }
      if (!saved && samples.filter(usable).length >= 15) {
        saved = true
        // A first-time game: the longer look refines what was applied at first.
        if (!learned) setAutoSharp({ value: rec, source: 'tuned' })
        void saveSettings((x) => ({ ...x, autoSharpness: { ...x.autoSharpness, games: { ...x.autoSharpness.games, [titleId]: { name, ...learn(x.autoSharpness.games[titleId], rec) } } } }))
      }
    }
    const t = setInterval(tick, 3000)
    return () => clearInterval(t)
    // Per game and per stream; the profile's own strength is only the starting point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharpOn, titleId, isStreaming])
  useEffect(() => {
    void session?.setSharpnessOverride(autoSharp && autoSharp.source !== 'measuring' && sharpAb === 'auto' ? autoSharp.value : null)
  }, [session, autoSharp, sharpAb])
  // ----- Game Network Mode: on while streaming, everything restored afterwards -----
  const [netMode, setNetMode] = useState<NetModeStatus | null>(null)
  const netModeOn = settings.gameNetworkMode && state === 'streaming'
  useEffect(() => {
    if (!netModeOn) return
    void nx().netmode.begin().then(setNetMode)
    return () => {
      setNetMode(null)
      void nx().netmode.end()
    }
  }, [netModeOn])
  // ----- Latency Lab: the last five stats samples feed the breakdown -----
  const latencySamples = useRef<LatencySample[]>([])
  // ----- on-screen controller -----
  const [vpad, setVpad] = useState(false)
  const onVirtual = useCallback((mask: number) => sessionRef.current?.input.setVirtualButtons(mask), [])
  // ----- mini player (small always-on-top window) -----
  const [mini, setMini] = useState(false)
  const miniRef = useRef(false)
  const toggleMini = useCallback(async () => {
    const on = await nx().app.setMiniPlayer(!miniRef.current)
    miniRef.current = on
    setMini(on)
    // The app header and notifications stay out of the small window.
    document.documentElement.dataset.mini = String(on)
  }, [])
  // Leaving the stream always brings the normal window back.
  useEffect(
    () => () => {
      if (miniRef.current) void nx().app.setMiniPlayer(false)
      delete document.documentElement.dataset.mini
    },
    []
  )
  // The on-screen controller and the mini player need a free mouse: capture waits until they close.
  useEffect(() => {
    const input = session?.input
    if (!input) return
    input.setCaptureSuspended(vpad || mini)
    return () => input.setCaptureSuspended(false)
  }, [vpad, mini, session])
  const [kbm, setKbm] = useState<{ active: boolean; captured: boolean }>({ active: false, captured: false })
  const [keyGuide, setKeyGuide] = useState(false)
  const [layout, setLayout] = useState(settings.controller.kbmLayout)
  const [layoutFlash, setLayoutFlash] = useState(false)
  const [cheat, setCheat] = useState(false)
  const cheatShown = useRef(false)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastProfile = useRef(profile.settings)

  // ----- session lifecycle -----
  useEffect(() => {
    const el = container.current
    if (!el) return
    const primary = hardware?.displays.find((d) => d.primary)
    const s = new StreamSession(el, {
      transport: autoTransport(),
      log: (level, m) => nx().logs.write(level, 'engine', m),
      serverId: consoleId,
      consoleName,
      profileId: profile.id,
      locale: settings.locale,
      profile: profile.settings,
      controller: settings.controller,
      audio: settings.audio,
      network: settings.network,
      autoReconnect: settings.autoReconnect,
      maxReconnectAttempts: settings.maxReconnectAttempts,
      connectionType: probe?.connectionType ?? 'unknown',
      displayHz: primary?.refreshHz ?? 60,
      h264Level42: settings.experimental.h264Level42
    })
    sessionRef.current = s
    setSession(s)
    const offs = [
      s.on('state', (e) => {
        setState(e.state)
        setDetail(e.detail)
      }),
      s.on('error', setError),
      s.on('pads', setPads),
      s.on('dialog', setDialog),
      s.on('warning', (m) => toast({ title: m, tone: 'warn' })),
      s.on('title', (t) => {
        // An all-zero title ID is the Xbox Home screen: drop the game name and art (so captures and
        // the toolbar stop showing the previous game) and don't ask Xbox Live about it.
        if (isHomeTitle(t.titleId)) {
          gameRef.current = null
          restoreRef.current()
          lastLookup.current = null
          setTitle(null)
          setTitleArt(null)
          setTitleId(null)
          titleRef.current = null
          return
        }
        if (t.name) setTitle(t.name)
        if (t.titleId && t.titleId === lastLookup.current) return
        lastLookup.current = t.titleId ?? null
        if (t.titleId)
          void nx()
            .titles.lookup(t.titleId)
            .then((r) => {
              if (r.ok && r.value) {
                setTitle(r.value.name)
                setTitleArt(r.value.image ?? null)
                setTitleId(r.value.titleId)
                titleRef.current = r.value.name
                applyGameRef.current(r.value.titleId, r.value.name)
              }
            })
      }),
      s.on('kbm', setKbm),
      s.on('stats', (snap) => {
        setQuality(snap.width ? { w: snap.width, h: snap.height ?? 0, fps: snap.fps } : null)
        latencySamples.current = [...latencySamples.current.slice(-4), snap]
        watchLowStart(snap)
        if (settingsRef.current.companion.on && snap.width) {
          companionStart.current ??= Date.now()
          nx().companion.push({
            streaming: true,
            consoleName,
            title: titleRef.current ?? undefined,
            titleId: titleIdRef.current ?? undefined,
            art: titleArtRef.current ?? undefined,
            startedAt: companionStart.current,
            stats: { rttMs: snap.rttMs, fps: snap.fps, resolution: `${snap.width}x${snap.height}`, bitrateKbps: snap.bitrateKbps, lossPct: snap.packetLossPct, stability: null }
          })
        }
      }),
      s.on('kbmLayout', (l) => {
        const g = gameRef.current
        if (g && settingsRef.current.perGame[g.id] && settingsRef.current.perGame[g.id].kbmLayout !== l && !baseLayout.current)
          void saveSettings((x) => ({ ...x, perGame: { ...x.perGame, [g.id]: { ...x.perGame[g.id], kbmLayout: l } } }))
        setLayout(l)
        setLayoutFlash(true)
        setTimeout(() => setLayoutFlash(false), 2200)
      }),
      s.on('decision', (d) => {
        if (d.action === 'suggest-tier') setSuggestion(d)
        else if (d.explanation.startsWith('No new video') || (verboseAdaptive.current && d.action !== 'keyframe')) toast({ title: `Adaptive Engine · ${d.action === 'recovered' ? 'Recovered' : d.action === 'detected' ? 'Condition detected' : 'Adjusted'}`, body: d.explanation, tone: d.action === 'recovered' ? 'ok' : 'info', key: 'adaptive' })
      })
    ]
    // What the console decides at the start, and one automatic reconnect when it starts low.
    const tier = profile.settings.resolution
    const low = { samples: [] as LowStartSample[], first: 0, done: false }
    const dims = () => {
      const d = s.serverVideoDims()
      return d.width ? `${d.width}x${d.height}` : 'no size yet'
    }
    function watchLowStart(snap: StreamStatsSnapshot) {
      if (low.done || !snap.height) return
      if (!low.first) {
        low.first = snap.t
        log.info(`First frame ${snap.width}x${snap.height} at ${Math.round(snap.fps)} fps (asked for ${tier}; console reports ${dims()}; ${snap.candidateType}, ${snap.rttMs ?? '?'} ms)`)
      }
      low.samples.push({ t: snap.t, height: snap.height, rttMs: snap.rttMs, lossPct: snap.packetLossPct })
      const v = lowStartVerdict(tier, s.serverVideoDims().height, low.first, low.samples)
      if (v === 'ok') {
        low.done = true
        if (snap.height >= targetHeight(tier, s.serverVideoDims().height) * 0.95) clearLowStartRetry(consoleId)
      } else if (v === 'low') {
        low.done = true
        log.info(`Console started at ${snap.width}x${snap.height} on a healthy connection (asked for ${tier}; console reports ${dims()}; ${snap.rttMs ?? '?'} ms, ${snap.packetLossPct}% loss)`)
        if (settingsRef.current.retryLowStart && takeLowStartRetry(consoleId)) {
          lowStartRef.current = 'retried'
          stopReason.current = 'low-start'
          toast({ title: `Your console started at ${snap.height}p`, body: 'Starting a fresh stream for 1080p…', tone: 'info', key: 'lowstart' })
          setTimeout(() => onRetryRef.current(), 1200)
        } else {
          lowStartRef.current = 'prompted'
          setLowStart(snap.height)
        }
      }
    }
    // Development demo only: the capture flows read the live session.
    void isDemo().then((d) => d && ((window as unknown as { __nxSession?: StreamSession }).__nxSession = s))
    if (settings.display.startFullscreen) void nx().app.setFullscreen(true)
    void s.start()
    const offPower = nx().app.onPowerEvent((e) => void s.handlePowerEvent(e))
    return () => {
      offs.forEach((o) => o())
      offPower()
      if (settingsRef.current.companion.on) nx().companion.push({ streaming: false })
      void (async () => {
        await stopRecordingRef.current?.()
        if (s.state !== 'ended' && s.state !== 'failed') await s.stop(stopReason.current)
        if (s.hasData()) {
          const rec = s.buildRecord()
          if (titleRef.current) rec.summary.title = titleRef.current
          if (lowStartRef.current) rec.summary.lowStart = lowStartRef.current
          await nx().session.record(rec)
          store.setLastSession(rec)
          void refreshHistory()
        }
        s.destroy()
      })()
      sessionRef.current = null
      void nx().app.setFullscreen(false)
    }
    // Session is created once per mount; live settings are applied by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Live-apply profile / controller / audio changes.
  useEffect(() => {
    const s = sessionRef.current
    if (!s || lastProfile.current === profile.settings) return
    lastProfile.current = profile.settings
    void s.applyProfile(profile.settings).then((reconnect) => setNeedsReconnect(reconnect))
  }, [profile.settings])
  useEffect(() => sessionRef.current?.setControllerConfig(settings.controller), [settings.controller])
  useEffect(() => sessionRef.current?.setAudioConfig(settings.audio), [settings.audio])
  useEffect(() => session?.renderer.setCompareSplit(compare ? 0.5 : -1), [compare, session])

  useEffect(() => {
    // The quick-start card is for newcomers: the first three streams with keyboard & mouse, and never
    // again once dismissed (F1 always shows the full key list).
    const seen = Number(localStorage.getItem('nx.kbmCheatSeen') ?? '0')
    if (state === 'streaming' && kbm.active && !cheatShown.current && seen < 3) {
      cheatShown.current = true
      localStorage.setItem('nx.kbmCheatSeen', String(seen + 1))
      setCheat(true)
      const t = setTimeout(() => setCheat(false), 12000)
      return () => clearTimeout(t)
    }
  }, [state, kbm.active])

  // ----- toolbar auto-hide -----
  const poke = useCallback(() => {
    // Mouse look while the mouse is captured must not pop the toolbar up.
    if (document.pointerLockElement) return
    setToolbar(true)
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => setToolbar(false), settings.display.hideToolbarAfterMs)
  }, [settings.display.hideToolbarAfterMs])
  useEffect(() => {
    poke()
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current)
    }
  }, [poke])

  // ----- controller menu: hold LB + RB + View to drive the toolbar with a controller -----
  const [padMenu, setPadMenu] = useState(false)
  useEffect(() => {
    const trigger = holdTrigger(700)
    const t = setInterval(() => {
      const held = navigator.getGamepads().some((g) => g?.connected && g.buttons[4]?.pressed && g.buttons[5]?.pressed && g.buttons[8]?.pressed)
      if (trigger(held, performance.now())) setPadMenu((m) => !m)
    }, 50)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (!session) return
    if (padMenu) {
      // The console gets neutral input while the menu is open.
      session.input.setEnabled(false)
      if (hideTimer.current) clearTimeout(hideTimer.current)
      setToolbar(true)
      const f = setTimeout(() => document.querySelector<HTMLElement>('[role="toolbar"] button')?.focus(), 60)
      return () => clearTimeout(f)
    }
    // Hand input back only once every button is released, so the B that closed the menu never reaches the game.
    const t = setInterval(() => {
      if (navigator.getGamepads().some((g) => g?.connected && g.buttons.some((b) => b.pressed))) return
      clearInterval(t)
      session.input.setEnabled(true)
    }, 30)
    return () => clearInterval(t)
  }, [padMenu, session])
  const padHandlers = useMemo(
    () => ({
      back: () => (panel ? setPanel(null) : setPadMenu(false)),
      prevSection: () => undefined,
      nextSection: () => undefined
    }),
    [panel]
  )
  useGamepadNav(padMenu, padHandlers)
  useEffect(() => {
    // Opening a panel from the controller menu moves focus into it.
    if (padMenu && panel) setTimeout(() => moveFocus('up'), 60)
  }, [padMenu, panel])

  // Less distraction: moving the mouse only reveals the cursor; the toolbar comes up near the bottom edge.
  const [cursorIdle, setCursorIdle] = useState(false)
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onMove = useCallback(
    (e: React.MouseEvent) => {
      setCursorIdle(false)
      if (idleTimer.current) clearTimeout(idleTimer.current)
      idleTimer.current = setTimeout(() => setCursorIdle(true), 1500)
      if (e.clientY > window.innerHeight - 140) poke()
    },
    [poke]
  )
  useEffect(() => () => void (idleTimer.current && clearTimeout(idleTimer.current)), [])
  // The keyboard & mouse prompt starts centred, then shrinks to a small pill so it doesn't cover the game.
  const [promptCompact, setPromptCompact] = useState(false)
  const promptVisible = state === 'streaming' && kbm.active && !kbm.captured
  useEffect(() => {
    setPromptCompact(false)
    if (!promptVisible) return
    const t = setTimeout(() => setPromptCompact(true), 4000)
    return () => clearTimeout(t)
  }, [promptVisible])

  const disconnect = useCallback(() => {
    navigate('home')
  }, [navigate])

  // ----- clip recording -----
  const recorder = useRef<{ rec: MediaRecorder; id: string; queue: Promise<void> } | null>(null)
  const [recordingSince, setRecordingSince] = useState<number | null>(null)
  const [, forceTick] = useState(0)
  useEffect(() => {
    if (recordingSince === null) return
    const t = setInterval(() => forceTick((x) => x + 1), 1000)
    return () => clearInterval(t)
  }, [recordingSince])

  const stopRecording = useCallback(async () => {
    const r = recorder.current
    if (!r) return
    recorder.current = null
    setRecordingSince(null)
    await new Promise<void>((res) => {
      r.rec.onstop = () => res()
      try {
        r.rec.stop()
      } catch {
        res()
      }
    })
    await r.queue
    const file = await nx().captures.clipEnd(r.id)
    if (file) toast({ title: 'Clip saved', body: 'Find it in Captures.', tone: 'ok' })
  }, [toast])
  const stopRecordingRef = useRef(stopRecording)
  stopRecordingRef.current = stopRecording

  const toggleRecording = useCallback(async () => {
    if (recorder.current) return stopRecording()
    const sess = sessionRef.current
    const v = sess?.renderer.video.srcObject as MediaStream | null
    const a = sess?.audio.element.srcObject as MediaStream | null
    if (!v || !v.getVideoTracks().length) return toast({ title: 'Nothing to record yet', tone: 'warn' })
    const stream = new MediaStream([...v.getVideoTracks(), ...(a?.getAudioTracks() ?? [])])
    const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t)) ?? ''
    const ext: 'mp4' | 'webm' = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm'
    let rec: MediaRecorder
    try {
      rec = new MediaRecorder(stream, { mimeType: mimeType || undefined, videoBitsPerSecond: 16_000_000, audioBitsPerSecond: 160_000 })
    } catch (e) {
      return toast({ title: 'Recording is not available', body: (e as Error).message, tone: 'danger' })
    }
    const id = await nx().captures.clipBegin(ext, titleRef.current)
    const state = { rec, id, queue: Promise.resolve() }
    // Chunks are forwarded strictly in order so the file is never corrupted.
    rec.ondataavailable = (e) => {
      if (!e.data.size) return
      state.queue = state.queue.then(async () => nx().captures.clipChunk(id, new Uint8Array(await e.data.arrayBuffer())))
    }
    rec.start(1000)
    recorder.current = state
    setRecordingSince(Date.now())
  }, [stopRecording, toast])

  // ----- "Record that": rolling buffer of the last 30–60 s (opt-in) -----
  const replay = useRef<ReplayBuffer | null>(null)
  const [replayReady, setReplayReady] = useState(0)
  const replayMime = useRef('')
  useEffect(() => {
    if (!settings.replayBuffer || state !== 'streaming') return
    const pick = () => ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) ?? ''
    const mimeType = pick()
    replayMime.current = mimeType
    const buf = new ReplayBuffer({
      stream: () => {
        const sess = sessionRef.current
        const v = sess?.renderer.video.srcObject as MediaStream | null
        const a = sess?.audio.element.srcObject as MediaStream | null
        return v?.getVideoTracks().length ? new MediaStream([...v.getVideoTracks(), ...(a?.getAudioTracks() ?? [])]) : null
      },
      // A lower bitrate than manual clips keeps two rolling recorders light on memory (~75 MB each at most).
      createRecorder: (stream) => new MediaRecorder(stream, { mimeType: mimeType || undefined, videoBitsPerSecond: 10_000_000, audioBitsPerSecond: 128_000 }) as unknown as RecorderLike
    })
    if (!buf.start()) return
    replay.current = buf
    const t = setInterval(() => setReplayReady(buf.available()), 1000)
    return () => {
      clearInterval(t)
      buf.stop()
      replay.current = null
      setReplayReady(0)
    }
  }, [settings.replayBuffer, state])

  const recordThat = useCallback(async () => {
    const buf = replay.current
    if (!buf) return toast({ title: 'Record that is off', body: 'Turn it on in Settings › General to keep the last minute ready.', tone: 'info' })
    const got = await buf.save()
    if (!got) return toast({ title: 'Nothing to save yet', body: 'Give it a few seconds.', tone: 'warn' })
    const ext: 'mp4' | 'webm' = replayMime.current.startsWith('video/mp4') ? 'mp4' : 'webm'
    const id = await nx().captures.clipBegin(ext, titleRef.current)
    for (const b of got.blobs) nx().captures.clipChunk(id, new Uint8Array(await b.arrayBuffer()))
    const file = await nx().captures.clipEnd(id)
    if (file) toast({ title: `Saved the last ${got.seconds} seconds`, body: 'Find it in Captures.', tone: 'ok' })
  }, [toast])

  const [shotPreview, setShotPreview] = useState<{ src: string; key: number } | null>(null)
  const shotTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => void (shotTimer.current && clearTimeout(shotTimer.current)), [])
  const screenshot = useCallback(async () => {
    const s = sessionRef.current
    if (!s) return
    try {
      const b64 = await s.renderer.screenshot()
      const r = await nx().app.saveScreenshot(b64, titleRef.current)
      if (r.ok) {
        // Console-style feedback: a brief flash and a thumbnail card instead of a text toast.
        setShotPreview({ src: `data:image/png;base64,${b64}`, key: Date.now() })
        if (shotTimer.current) clearTimeout(shotTimer.current)
        shotTimer.current = setTimeout(() => setShotPreview(null), 3500)
      } else toast({ title: 'Screenshot failed', body: r.error.message, tone: 'danger' })
    } catch (e) {
      toast({ title: 'Screenshot failed', body: (e as Error).message, tone: 'danger' })
    }
  }, [toast])

  const cycleOverlay = useCallback(() => {
    const order = ['off', 'minimal', 'detailed', 'engineering'] as const
    const next = order[(order.indexOf(settings.display.overlayLevel) + 1) % order.length]
    void saveSettings((x) => ({ ...x, display: { ...x.display, overlayLevel: next } }))
  }, [settings.display.overlayLevel, saveSettings])

  const toggleFullscreen = useCallback(() => void nx().app.setFullscreen(!store.fullscreen), [store.fullscreen])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'F1') {
        e.preventDefault()
        setKeyGuide((v) => !v)
      } else if (e.key === 'F11') {
        e.preventDefault()
        toggleFullscreen()
      // App shortcuts use function keys so they never collide with keyboard & mouse game controls.
      } else if (e.code === 'F2') cycleOverlay()
      else if (e.code === 'F3') void toggleMini()
      else if (e.ctrlKey && e.altKey && e.code === 'KeyQ') disconnect()
      else if (e.code === 'F8') void screenshot()
      else if (e.code === 'F7') void toggleRecording()
      else if (e.code === 'F6') void recordThat()
      else if (e.code === 'F10') sessionRef.current?.requestKeyframe()
      else if (e.code === 'F9') void saveSettings((x) => ({ ...x, audio: { ...x.audio, muted: !x.audio.muted } }))
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleFullscreen, cycleOverlay, disconnect, screenshot, saveSettings, toggleRecording, recordThat, toggleMini])

  // The mini player shows only the game: open panels and guides close.
  useEffect(() => {
    if (!mini) return
    setPanel(null)
    setKeyGuide(false)
    setVpad(false)
  }, [mini])

  const connecting = !['streaming', 'failed', 'ended'].includes(state)
  const stepIndex = STEPS.findIndex((s) => s.state === state)
  const streaming = state === 'streaming'
  // A new stream starts a new "unlocked this session" count; each game's starting point is noted
  // the first time it appears.
  useEffect(() => clearBaselines(), [])
  useEffect(() => {
    if (!titleId || !streaming) return
    const name = title ?? ''
    void nx()
      .titles.achievements(titleId, true)
      .then((r) => r.ok && noteBaseline(titleId, name, r.value.list))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [titleId, streaming])
  // Xbox Live's own status, checked only when something went wrong.
  const statusIssues = streamingIssues(useXboxStatus(!!error).data)
  // When the picture first arrived, for the toolbar's "playing for" time.
  const [since, setSince] = useState<number | null>(null)
  useEffect(() => {
    if (streaming && since === null) setSince(Date.now())
  }, [streaming, since])

  const toggleMic = async () => {
    const s = sessionRef.current
    if (!s) return
    const on = await s.audio.setMicrophone(!mic, settings.audio.inputDeviceId)
    setMic(on)
    log.info(`microphone ${on ? 'on' : 'off'}`)
  }

  return (
    <div
      className={`pad-scope ${mini ? 'stream-mini' : ''}`}
      onMouseMove={onMove}
      onDoubleClick={() => mini && void toggleMini()}
      style={{ position: 'absolute', inset: 0, background: '#000', cursor: streaming && cursorIdle && !toolbar && !panel ? 'none' : 'default', overflow: 'hidden' }}
    >
      <div ref={container} style={{ position: 'absolute', inset: 0 }} />

      {session && streaming && !mini && (
        <PerformanceOverlay
          session={session}
          level={settings.display.overlayLevel}
          position={settings.display.overlayPosition}
          scale={settings.display.overlayScale}
          opacity={settings.display.overlayOpacity}
          onMove={(p) => void saveSettings((x) => ({ ...x, display: { ...x.display, overlayPosition: p } }))}
        />
      )}

      {/* Connection progress */}
      {connecting && !error && (
        <ConnectStage
          consoleType={store.streamTarget?.consoleType ?? 'XboxSeriesX'}
          consoleName={consoleName}
          reconnecting={state === 'reconnecting'}
          detail={state === 'reconnecting' ? detail : `${profile.name} · ${profile.settings.resolution === '1080p-hq' ? '1080p HQ' : profile.settings.resolution}`}
          stepIndex={stepIndex}
          on={state !== 'starting'}
          onCancel={disconnect}
          game={store.streamGame}
        />
      )}

      {/* Error */}
      {error && (
        <div className="error-stage">
          <ErrorBackdrop consoleType={store.streamTarget?.consoleType ?? 'XboxSeriesX'} />
          <div className="card col error-card" style={{ width: 520, gap: 'var(--s4)', padding: 'var(--s8)' }}>
            <Icon name="alert" size={28} style={{ color: 'var(--danger)' }} />
            <h2>{error.title}</h2>
            <p className="muted">{error.message}</p>
            {statusIssues.length > 0 && (
              <p className="callout warn" style={{ margin: 0 }}>
                Xbox Live itself reports problems right now with {statusIssues.map((i) => i.service).join(' and ')}, which may be the cause.
              </p>
            )}
            {error.actions.length > 0 && (
              <ul className="muted" style={{ margin: 0, paddingLeft: 'var(--s5)', fontSize: 'var(--fs-13)' }}>
                {error.actions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            )}
            <span className="faint mono">Code: {error.code}</span>
            <div className="row">
              <button className="btn primary" onClick={onRetry} autoFocus>
                <Icon name="refresh" size={16} /> Try again
              </button>
              <button className="btn" onClick={() => navigate('network')}>
                Network Lab
              </button>
              <button className="btn ghost" onClick={() => openReportProblem({ streamError: { code: error.code, title: error.title } })}>
                Report this
              </button>
              <button className="btn ghost" onClick={disconnect}>
                Back to Home
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Banners */}
      {streaming && !mini && lowStart !== null && !needsReconnect && (
        <div style={{ position: 'absolute', top: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 25, width: 'min(640px, 90%)' }}>
          <div className="toast" style={{ alignItems: 'center' }} role="status">
            <Icon name="monitor" size={16} style={{ color: 'var(--accent)' }} />
            <div style={{ flex: 1 }}>
              <strong>Your console started this stream at {lowStart}p</strong>
              <span className="muted">Your connection is fine, so a fresh start usually gets 1080p.</span>
            </div>
            <button className="btn sm primary" onClick={() => { stopReason.current = 'low-start'; onRetry() }}>
              Reconnect for 1080p
            </button>
            <button className="btn icon sm ghost" aria-label="Dismiss" onClick={() => setLowStart(null)}>
              <Icon name="close" size={14} />
            </button>
          </div>
        </div>
      )}
      {streaming && !mini && (suggestion || needsReconnect) && (
        <div style={{ position: 'absolute', top: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 25, width: 'min(640px, 90%)' }}>
          <div className="toast" style={{ alignItems: 'center' }}>
            <Icon name="sparkle" size={16} style={{ color: 'var(--accent)' }} />
            <div style={{ flex: 1 }}>
              <strong>{needsReconnect ? 'Reconnect to apply' : 'Adaptive Engine recommendation'}</strong>
              <span className="muted">{needsReconnect ? 'Resolution, codec and bitrate changes take effect on a new session.' : suggestion?.explanation}</span>
            </div>
            <button className="btn sm primary" onClick={onRetry}>
              Reconnect
            </button>
            <button className="btn icon sm ghost" aria-label="Dismiss" onClick={() => (needsReconnect ? setNeedsReconnect(false) : setSuggestion(null))}>
              <Icon name="close" size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Keyboard & mouse capture prompt */}
      {streaming && kbm.active && !kbm.captured && !panel && !dialog && !vpad && !mini && (
        <button
          className={`kbm-prompt ${promptCompact ? 'compact' : ''}`}
          onClick={() => sessionRef.current?.input.captureMouse()}
        >
          <Icon name="keyboard" size={18} />
          <span>
            <strong>Click to play with mouse & keyboard</strong>
            <span className="muted">Esc releases the mouse · F1 shows the keys</span>
          </span>
        </button>
      )}
      {keyGuide && <KeyGuide controller={settings.controller} onClose={() => setKeyGuide(false)} />}
      {streaming && kbm.active && (kbm.captured || layoutFlash) && (
        <div className="kbm-chip" role="status">
          {KBM_LAYOUTS.find((l) => l.id === layout)?.name}
          {settings.controller.layoutSwitchKey && (
            <span className="faint" style={{ fontWeight: 500 }}>
              <span className="kbd">{keyLabel(settings.controller.layoutSwitchKey)}</span> switch
            </span>
          )}
        </div>
      )}
      {streaming && cheat && !keyGuide && !mini && (
        <div
          className="cheatsheet"
          role="dialog"
          aria-label="Keyboard and mouse quick start"
          onClick={() => {
            setCheat(false)
            localStorage.setItem('nx.kbmCheatSeen', '3')
          }}
        >
          <div className="row between" style={{ marginBottom: 8 }}>
            <strong>Playing with keyboard & mouse</strong>
            <span className="faint" style={{ fontSize: 12 }}>click to close</span>
          </div>
          {[
            ['Move', 'W A S D'],
            ['Look and aim', 'Mouse'],
            ['Fire / Aim', 'Left / Right click'],
            ['Jump', 'Space'],
            ['Sprint', 'Shift'],
            ['Interact / Reload', 'E or R'],
            ['Enter vehicle', 'F'],
            ['Driving layout', keyLabel(settings.controller.layoutSwitchKey || 'CapsLock')],
            ['All keys', 'F1'],
            ['Free the mouse', 'Esc']
          ].map(([a, k]) => (
            <div key={a} className="line">
              <span>{a}</span>
              <b>{k}</b>
            </div>
          ))}
        </div>
      )}

      {mini && !error && (
        <div className="mini-chrome">
          <div className="mini-drag" title="Drag to move · double-click to go back" />
          <div className="mini-bar" role="toolbar" aria-label="Mini player">
            <span className="mini-title">
              {titleArt && <img src={titleArt} alt="" />}
              {title ?? consoleName}
            </span>
            <button className="btn icon sm ghost" aria-label="Back to the full window (F3)" title="Back to the full window (F3)" onClick={() => void toggleMini()}>
              <Icon name="fullscreen" size={15} />
            </button>
            <button className="btn icon sm ghost" aria-label={settings.audio.muted ? 'Unmute (F9)' : 'Mute (F9)'} title={settings.audio.muted ? 'Unmute (F9)' : 'Mute (F9)'} onClick={() => void saveSettings((x) => ({ ...x, audio: { ...x.audio, muted: !x.audio.muted } }))}>
              <Icon name={settings.audio.muted ? 'mute' : 'volume'} size={15} />
            </button>
            <button className="btn icon sm danger" aria-label="Disconnect" title="Disconnect (Ctrl+Alt+Q)" onClick={disconnect}>
              <Icon name="disconnect" size={15} />
            </button>
          </div>
        </div>
      )}

      {/* Toolbar */}
      {!connecting && !error && !mini && (
        <div
          role="toolbar"
          aria-label="Stream controls"
          onMouseEnter={() => hideTimer.current && clearTimeout(hideTimer.current)}
          style={{
            position: 'absolute',
            bottom: 24,
            left: '50%',
            transform: `translate(-50%, ${toolbar || panel || padMenu ? 0 : 24}px)`,
            opacity: toolbar || panel || padMenu ? 1 : 0,
            pointerEvents: toolbar || panel || padMenu ? 'auto' : 'none',
            transition: 'opacity var(--t-med) var(--ease), transform var(--t-med) var(--ease)',
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            padding: 6,
            borderRadius: 14,
            background: 'rgba(14,17,18,0.88)',
            border: '1px solid rgba(255,255,255,0.08)',
            boxShadow: 'var(--shadow-2)',
            backdropFilter: 'blur(12px)',
            zIndex: 30
          }}
        >
          <span style={{ padding: '0 10px', fontSize: 'var(--fs-12)', color: 'var(--text-2)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            <span className="dot ok" style={{ display: 'inline-block', marginRight: 8, verticalAlign: 'middle' }} />
            <span className="now-playing">
              {titleArt && <img src={titleArt} alt="" />}
              {title ?? consoleName}
            </span>
          </span>
          {since !== null && <ToolbarClock since={since} />}
          {quality && <QualityBadge q={quality} />}
          <TB icon={store.fullscreen ? 'exitFullscreen' : 'fullscreen'} label={store.fullscreen ? 'Exit fullscreen' : 'Fullscreen'} shortcut="F11" onClick={toggleFullscreen} />
          <TB icon={settings.audio.muted ? 'mute' : 'volume'} label="Audio" shortcut="F9" active={panel === 'audio'} onClick={() => setPanel(panel === 'audio' ? null : 'audio')} />
          {settings.experimental.microphone && <TB icon={mic ? 'mic' : 'micOff'} label={mic ? 'Microphone on (experimental)' : 'Microphone off (experimental)'} active={mic} onClick={() => void toggleMic()} />}
          {titleId && <TB icon="trophy" label="Achievements" active={panel === 'achievements'} onClick={() => setPanel(panel === 'achievements' ? null : 'achievements')} />}
          <TB icon="dpad" label="On-screen controller" active={vpad} onClick={() => setVpad((v) => !v)} />
          <TB icon="grid" label="Switch game" active={panel === 'games'} onClick={() => setPanel(panel === 'games' ? null : 'games')} />
          <TB icon="gamepad" label="Controllers" active={panel === 'controller'} onClick={() => setPanel(panel === 'controller' ? null : 'controller')} />
          <TB icon="sliders" label="Stream settings" active={panel === 'quality'} onClick={() => setPanel(panel === 'quality' ? null : 'quality')} />
          <TB icon="pulse" label="Latency" active={panel === 'latency'} onClick={() => setPanel(panel === 'latency' ? null : 'latency')} />
          <TB icon="chart" label={`Statistics: ${settings.display.overlayLevel}`} shortcut="F2" active={settings.display.overlayLevel !== 'off'} onClick={cycleOverlay} />
          <TB icon="pip" label="Mini player" shortcut="F3" onClick={() => void toggleMini()} />
          <TB icon="camera" label="Screenshot" shortcut="F8" onClick={() => void screenshot()} />
          <button className="btn sm ghost" style={{ height: 36, color: recordingSince ? '#fff' : undefined }} title="Record a clip (F7)" onClick={() => void toggleRecording()}>
            {recordingSince ? <span className="rec-dot" /> : <span style={{ width: 9, height: 9, borderRadius: '50%', border: '2px solid currentColor', display: 'inline-block' }} />}
            {recordingSince ? new Date(Date.now() - recordingSince).toISOString().slice(14, 19) : 'Record'}
          </button>
          {replayReady > 0 && (
            <button className="btn sm ghost" style={{ height: 36 }} title="Record that: save the last moments (F6)" onClick={() => void recordThat()}>
              <Icon name="clock" size={15} /> Save {replayReady} s
            </button>
          )}
          <div style={{ width: 1, height: 22, background: 'rgba(255,255,255,0.1)', margin: '0 4px' }} />
          <button className="btn sm danger" onClick={disconnect} title="Disconnect (Ctrl+Alt+Q)" style={{ height: 36 }}>
            <Icon name="disconnect" size={16} /> Disconnect
          </button>
        </div>
      )}

      {shotPreview && (
        <>
          <div key={`flash-${shotPreview.key}`} className="capture-flash" aria-hidden />
          <div key={`card-${shotPreview.key}`} className="capture-card" role="status">
            <img src={shotPreview.src} alt="" />
            <span>
              <strong>Screenshot saved</strong>
              <span>{title ?? 'Captures'}</span>
            </span>
          </div>
        </>
      )}

      {vpad && streaming && !mini && <VirtualPad onChange={onVirtual} onClose={() => setVpad(false)} />}

      {padMenu && !connecting && (
        <div className="button-hints show pad-menu-hints">
          <span>
            <PadGlyph b="A" /> Select
          </span>
          <span>
            <PadGlyph b="B" /> {panel ? 'Close panel' : 'Back to game'}
          </span>
          <span className="faint">Game input paused</span>
        </div>
      )}

      {panel && !connecting && (
        <div style={{ position: 'absolute', bottom: 84, left: '50%', transform: 'translateX(-50%)', zIndex: 31, width: 380 }} className="card" onMouseEnter={() => hideTimer.current && clearTimeout(hideTimer.current)}>
          {panel === 'audio' && <AudioPanel />}
          {panel === 'controller' && <ControllerPanel pads={pads} onTest={(slot) => session?.input.testRumble(slot)} />}
          {panel === 'quality' && (
            <QualityPanel
              compare={compare}
              setCompare={setCompare}
              game={titleId && title ? { id: titleId, name: title } : null}
              onRemember={rememberGame}
              netMode={netMode}
              sharp={{ auto: autoSharp, ab: sharpAb, setAb: setSharpAb }}
            />
          )}
          {panel === 'achievements' && titleId && <AchievementsPanel titleId={titleId} title={title} />}
          {panel === 'latency' && <LatencyPanel samples={latencySamples} refreshHz={store.hardware?.displays.find((d) => d.primary)?.refreshHz ?? 60} />}
          {panel === 'games' && <GamesPanel consoleId={consoleId} current={title} onLaunched={() => setPanel(null)} />}
        </div>
      )}

      {dialog && (
        <Modal
          title={dialog.title}
          actions={dialog.buttons.map((b, i) => (
            <button
              key={b}
              className={`btn ${i === 0 ? 'primary' : ''}`}
              onClick={() => {
                session?.answerDialog(dialog.id, i)
                setDialog(null)
              }}
            >
              {b}
            </button>
          ))}
        >
          <p>{dialog.text}</p>
        </Modal>
      )}
    </div>
  )
}

/** Achievements for the game being played: progress, then what is likely next (most common locked first). */
function AchievementsPanel({ titleId, title }: { titleId: string; title: string | null }) {
  const [data, setData] = useState<AchievementSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showUnlocked, setShowUnlocked] = useState(false)
  useEffect(() => {
    void nx()
      .titles.achievements(titleId, true)
      .then((r) => (r.ok ? setData(r.value) : setError(r.error.message)))
  }, [titleId])
  if (error) return <p className="muted">Achievements are not available for this game.</p>
  if (!data) return <div className="skeleton" style={{ height: 160 }} />
  if (!data.total) return <p className="muted">{title ?? 'This game'} has no achievements.</p>
  const pct = Math.round((data.earned / data.total) * 100)
  // The same order as game pages: likeliest next unlocks first, newest unlocks first.
  const list = achievementView(data.list, showUnlocked ? 'unlocked' : 'easiest')
  const base = sessionBaselines().find((b) => b.titleId === data.titleId)
  const isNew = (id: string) => !!base && !base.ids.has(id)
  return (
    <div className="col ach-panel">
      <div className="row between">
        <h3>Achievements</h3>
        <span className="muted" style={{ fontSize: 12 }}>
          {data.gamerscore} / {data.maxGamerscore} G
        </span>
      </div>
      <div className="ach-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${data.earned} of ${data.total} unlocked`}>
        <i style={{ width: `${pct}%` }} />
      </div>
      <div className="row between" style={{ fontSize: 12 }}>
        <span>
          {data.earned} of {data.total} unlocked ({pct}%)
        </span>
        <Segmented label="Show" value={showUnlocked ? 'done' : 'next'} options={[{ value: 'next', label: 'Up next' }, { value: 'done', label: 'Unlocked' }]} onChange={(v) => setShowUnlocked(v === 'done')} />
      </div>
      <div className="ach-list">
        {list.length === 0 && <p className="muted">{showUnlocked ? 'Nothing unlocked yet.' : 'Everything unlocked. Nice.'}</p>}
        {list.slice(0, 60).map((a) => (
          <div key={a.id} className={`ach ${a.unlocked ? 'done' : ''}`}>
            <span className="icon">{a.icon ? <img src={artUrl(a.icon, 96)} alt="" loading="lazy" /> : <Icon name="trophy" size={18} />}</span>
            <span className="text">
              <strong>{a.name}</strong>
              <span>{a.description}</span>
            </span>
            <span className="meta">
              {a.unlocked && isNew(a.id) && <span className="ach-new">New</span>}
              {a.gamerscore > 0 && <b>{a.gamerscore} G</b>}
              {a.rarity !== undefined && (
                <span className={`ach-rarity ${rarityTier(a.rarity) ?? ''}`}>
                  {rarityTier(a.rarity) === 'ultra' ? 'Ultra rare · ' : rarityTier(a.rarity) === 'rare' ? 'Rare · ' : ''}
                  {formatRarity(a.rarity)}
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

const LATENCY_COLORS: Record<LatencySegment['key'], string> = { network: '#4f97d4', console: '#30b46a', buffer: '#a882ff', decode: '#d08a1a', display: '#e8618c' }

/** Latency Lab: the total delay from input to picture and where it goes, updated every second. */
function LatencyPanel({ samples, refreshHz }: { samples: React.MutableRefObject<LatencySample[]>; refreshHz: number }) {
  const [b, setB] = useState(() => latencyBreakdown(samples.current, refreshHz))
  useEffect(() => {
    const t = setInterval(() => setB(latencyBreakdown(samples.current, refreshHz)), 1000)
    return () => clearInterval(t)
  }, [samples, refreshHz])
  if (!b) return <div className="skeleton" style={{ height: 160 }} />
  return (
    <div className="col latency">
      <div className="row between" style={{ alignItems: 'baseline' }}>
        <h3>Latency</h3>
        <span className="lat-total">
          ≈ {Math.round(b.total)}
          <small> ms</small>
        </span>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        {b.verdict}
      </p>
      <div className="lat-bar" role="img" aria-label={`About ${Math.round(b.total)} milliseconds from input to picture`}>
        {b.segments.map((s) => (
          <i key={s.key} title={`${s.label}: ${s.ms.toFixed(1)} ms${s.estimate ? ' (estimate)' : ''}`} className={s.estimate ? 'est' : ''} style={{ flexGrow: Math.max(0.5, s.ms), background: LATENCY_COLORS[s.key] }} />
        ))}
      </div>
      <ul className="lat-list">
        {b.segments.map((s) => (
          <li key={s.key}>
            <span className={`sw ${s.estimate ? 'est' : ''}`} style={{ background: LATENCY_COLORS[s.key] }} />
            <span className="name">
              {s.label}
              {s.estimate && <em> estimate</em>}
            </span>
            <b>{s.ms < 10 ? s.ms.toFixed(1) : Math.round(s.ms)} ms</b>
          </li>
        ))}
      </ul>
      <span className="faint" style={{ fontSize: 11.5 }}>
        Measured live on this PC every second; the console's encoding time is a typical value because the console doesn't report it.
      </span>
    </div>
  )
}

/** Recent games, opened on the console being streamed without leaving the stream. */
function GamesPanel({ consoleId, current, onLaunched }: { consoleId: string; current: string | null; onLaunched: () => void }) {
  const { toast } = useStore()
  const recent = useRecentTitles()
  const games = recent.data ? recent.data.filter((g) => g.productId) : recent.loading ? null : []
  const [busy, setBusy] = useState<string | null>(null)
  const open = async (g: TitleInfo) => {
    if (!g.productId) return
    setBusy(g.titleId)
    const r = await nx().consoles.launch(consoleId, g.productId)
    setBusy(null)
    if (r.ok) {
      toast({ title: `Opening ${g.name}`, tone: 'ok' })
      onLaunched()
    } else toast({ title: `Couldn't open ${g.name}`, body: 'Turn on Remote features on your Xbox (Settings › Devices & connections › Remote features).', tone: 'danger' })
  }
  return (
    <div className="col">
      <h3>Switch game</h3>
      {games === null && <div className="skeleton" style={{ height: 120 }} />}
      {games?.length === 0 && <p className="muted">No recent games with a Store listing. Use the Xbox button on your controller (or Home key) to open the guide.</p>}
      {!!games?.length && (
        <div className="games-panel">
          {games.slice(0, 12).map((g) => (
            <button key={g.titleId} className={`game-mini ${g.name === current ? 'current' : ''}`} disabled={!!busy} onClick={() => void open(g)} title={g.name === current ? `${g.name} (playing)` : `Open ${g.name}`}>
              <span className="art">{g.image ? <img src={artUrl(g.image, 160)} alt="" /> : g.name.slice(0, 1)}</span>
              <span className="name">{busy === g.titleId ? 'Opening…' : g.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function AudioPanel() {
  const { settings, saveSettings } = useStore()
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([])
  useEffect(() => {
    void listAudioDevices().then((d) => setOutputs(d.outputs))
  }, [])
  const a = settings.audio
  return (
    <div className="col">
      <div className="row between">
        <h3>Audio</h3>
        <Switch label="Mute" checked={!a.muted} onChange={(v) => void saveSettings((x) => ({ ...x, audio: { ...x.audio, muted: !v } }))} />
      </div>
      <Slider label="Volume" value={a.volume} min={0} max={1} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => void saveSettings((x) => ({ ...x, audio: { ...x.audio, volume: v } }))} />
      <Select
        label="Output device"
        value={a.outputDeviceId}
        options={[{ value: '', label: 'System default' }, ...outputs.filter((o) => o.deviceId !== 'default').map((o) => ({ value: o.deviceId, label: o.label || 'Audio device' }))]}
        onChange={(v) => void saveSettings((x) => ({ ...x, audio: { ...x.audio, outputDeviceId: v } }))}
      />
      <div className="row between">
        <span>
          Night mode
          <span className="faint" style={{ display: 'block', fontSize: 12 }}>
            Quieter explosions, clearer voices
          </span>
        </span>
        <Switch label="Night mode" checked={a.nightMode} onChange={(v) => void saveSettings((x) => ({ ...x, audio: { ...x.audio, nightMode: v } }))} />
      </div>
    </div>
  )
}

function ControllerPanel({ pads, onTest }: { pads: ConnectedPad[]; onTest: (slot: number) => void }) {
  const { settings, saveSettings } = useStore()
  return (
    <div className="col">
      <h3>Controllers</h3>
      {pads.length === 0 ? (
        <Callout tone="neutral">No controller detected yet. Press any button on a connected controller.</Callout>
      ) : (
        pads.map((p) => (
          <div key={p.slot} className="row between">
            <span>
              <span className="badge" style={{ marginRight: 8 }}>
                P{p.slot + 1}
              </span>
              {p.name}
            </span>
            {p.vibration && (
              <button className="btn sm ghost" onClick={() => onTest(p.slot)}>
                Test rumble
              </button>
            )}
          </div>
        ))
      )}
      <div className="row between">
        <span>Keyboard & mouse</span>
        <Segmented
          label="Keyboard and mouse mode"
          value={settings.controller.kbmMode}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'auto', label: 'Auto' },
            { value: 'on', label: 'On' }
          ]}
          onChange={(v) => void saveSettings((x) => ({ ...x, controller: { ...x.controller, kbmMode: v } }))}
        />
      </div>
      <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>
        Hold View + Menu for {(settings.controller.guideChordMs / 1000).toFixed(1)} s to press the Xbox button. Hold LB + RB + View to open this menu with a controller. Keyboard & mouse: click the stream to capture the mouse, Esc releases it, F1 shows the keys. Auto turns it on whenever no controller is connected.
      </span>
    </div>
  )
}

type SharpState = { auto: { value: number; source: 'learned' | 'tuned' | 'measuring'; sessions?: number } | null; ab: 'auto' | 'profile'; setAb: (v: 'auto' | 'profile') => void }

function QualityPanel({ compare, setCompare, game, onRemember, netMode, sharp }: { compare: boolean; setCompare: (v: boolean) => void; game: { id: string; name: string } | null; onRemember: (on: boolean) => void; netMode: NetModeStatus | null; sharp: SharpState }) {
  const { settings, saveSettings, profile } = useStore()
  const remembered = !!game && !!settings.perGame[game.id]
  const pct = (v: number) => `${Math.round(v * 100)}%`
  const enhanced = profile.settings.renderMode === 'enhanced' && profile.settings.sharpen !== 'none'
  const a = sharp.auto
  const sharpStatus = !settings.autoSharpness.on
    ? `Off · the profile's ${pct(profile.settings.sharpness)} is used`
    : !enhanced
      ? 'Needs a profile with GPU enhancement and a sharpener'
      : !a
        ? 'Starts when a game is in front'
        : a.source === 'measuring'
          ? "Measuring this game's picture…"
          : a.source === 'tuned'
            ? `${pct(a.value)} for ${game?.name ?? 'this game'}, judged from its picture`
            : `${pct(a.value)} for ${game?.name ?? 'this game'}, learned over ${a.sessions ?? 1} session${(a.sessions ?? 1) === 1 ? '' : 's'}`
  return (
    <div className="col">
      <h3>Stream settings</h3>
      <Select
        label="Profile"
        value={profile.id}
        options={allProfiles(settings.customProfiles).map((p) => ({ value: p.id, label: p.name }))}
        onChange={(v) =>
          void saveSettings((x) => ({
            ...x,
            activeProfileId: v,
            // Changing the profile while a remembered game is in front updates that game's setup.
            perGame: game && x.perGame[game.id] ? { ...x.perGame, [game.id]: { ...x.perGame[game.id], profileId: v } } : x.perGame
          }))
        }
      />
      <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>{profile.description}</span>
      <div className="row between">
        <span>
          Game network mode
          <span className="faint" style={{ display: 'block', fontSize: 12 }}>
            {!settings.gameNetworkMode
              ? 'Off'
              : !netMode
                ? 'Starts with the stream'
                : [netMode.wifi === 'optimized' ? 'Wi-Fi in streaming mode' : netMode.wifi === 'not-wifi' ? 'Wired (no Wi-Fi changes needed)' : null, netMode.power === 'best' ? 'Best performance power' : netMode.power === 'already' ? 'Power already at best' : null, netMode.priority ? 'high priority' : null]
                    .filter(Boolean)
                    .join(' · ') || 'Nothing to change on this PC'}
          </span>
        </span>
        <Switch label="Game network mode" checked={settings.gameNetworkMode} onChange={(v) => void saveSettings((x) => ({ ...x, gameNetworkMode: v }))} />
      </div>
      {game && (
        <div className="row between">
          <span>
            Remember for {game.name}
            <span className="faint" style={{ display: 'block', fontSize: 12 }}>
              Uses this profile and keyboard layout whenever you play it
            </span>
          </span>
          <Switch label={`Remember for ${game.name}`} checked={remembered} onChange={onRemember} />
        </div>
      )}
      <div className="row between">
        <span>
          Auto sharpness
          <span className="faint" style={{ display: 'block', fontSize: 12 }}>
            {sharpStatus}
          </span>
        </span>
        <Switch label="Auto sharpness" checked={settings.autoSharpness.on} onChange={(v) => void saveSettings((x) => ({ ...x, autoSharpness: { ...x.autoSharpness, on: v } }))} />
      </div>
      {settings.autoSharpness.on && enhanced && a && a.source !== 'measuring' && (
        <div className="col" style={{ gap: 6 }}>
          <Segmented
            label="Compare sharpness"
            value={sharp.ab}
            options={[
              { value: 'auto', label: `A · Auto ${pct(a.value)}` },
              { value: 'profile', label: `B · Profile ${pct(profile.settings.sharpness)}` }
            ]}
            onChange={sharp.setAb}
          />
          <span className="faint" style={{ fontSize: 12 }}>
            Flip between A and B to compare. {sharp.ab === 'profile' ? 'Showing your profile’s strength.' : 'Showing the auto strength.'}
          </span>
        </div>
      )}
      <div className="row between">
        <span>Before / after split</span>
        <Switch label="Before and after comparison" checked={compare} disabled={profile.settings.renderMode !== 'enhanced'} onChange={setCompare} />
      </div>
      {profile.settings.renderMode !== 'enhanced' && <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>Comparison needs a profile with GPU enhancement.</span>}
    </div>
  )
}

const HERO_FOR: Record<string, 'hero-series-x' | 'hero-series-s' | null> = { tower: 'hero-series-x', compact: 'hero-series-s', classic: null }

/** Full-bleed connecting screen: the console photo behind segmented progress. */
/** Stream toolbar button. Defined at module level so React keeps the same DOM node across renders (and focus with it). */
/** Title IDs the console reports for its Home screen (no game in front). */
export const isHomeTitle = (id: string | undefined): boolean => !!id && /^(0x)?0+$/i.test(id)

/** Live picture quality in the toolbar: the received resolution and frame rate, explained when below 1080p. */
function QualityBadge({ q }: { q: { w: number; h: number; fps: number } }) {
  const full = q.h >= 1000
  const label = full ? '1080p' : `${q.h}p`
  const tip = full
    ? `Receiving ${q.w}×${q.h} at ${Math.round(q.fps)} fps, the best Remote Play sends.`
    : `Receiving ${q.w}×${q.h}. The console chooses the resolution from its own bandwidth estimate: a wired connection or the 1080p HQ profile usually brings 1080p back.`
  return (
    <span key={label} className={`q-badge ${full ? 'full' : 'reduced'}`} title={tip} aria-label={tip}>
      {label}
      <span>{Math.round(q.fps)}</span>
    </span>
  )
}

function TB({ icon, label, onClick, active, shortcut }: { icon: IconName; label: string; onClick: () => void; active?: boolean; shortcut?: string }) {
  return (
    <button className="btn icon ghost" aria-label={label} title={shortcut ? `${label} (${shortcut})` : label} onClick={onClick} style={{ color: active ? 'var(--accent)' : 'var(--text-1)' }} aria-pressed={active}>
      <Icon name={icon} />
    </button>
  )
}

function ErrorBackdrop({ consoleType }: { consoleType: string }) {
  const photo = useBrandAsset(HERO_FOR[consoleKind(consoleType)])
  return photo ? <img className="error-backdrop" src={photo} alt="" aria-hidden /> : null
}

function ConnectStage(p: { consoleType: string; consoleName: string; reconnecting: boolean; detail?: string; stepIndex: number; on: boolean; onCancel: () => void; game?: TitleInfo | null }) {
  const photo = useBrandAsset(HERO_FOR[consoleKind(p.consoleType)])
  const step = STEPS[Math.max(0, p.stepIndex)]
  const art = p.game?.image ? artUrl(p.game.image, 480) : null
  return (
    <div className={`connect-stage ${art ? 'with-game' : ''}`}>
      {art ? (
        <div className="game-stage" aria-hidden>
          <img className="game-stage-blur" src={art} alt="" />
          <img className="game-stage-cover" src={art} alt="" />
        </div>
      ) : photo ? (
        <img className="stage-media" src={photo} alt="" />
      ) : (
        <div className="stage-art">
          <span className="pulse-ring" />
          <span className="pulse-ring delay" />
          <ConsoleVisual consoleType={p.consoleType} on={p.on} size={360} />
        </div>
      )}
      <div className="stage-scrim" />
      <div className="connect-content">
        <span className="status-line">{p.reconnecting ? 'Reconnecting' : p.game ? `Connecting to ${p.consoleName}` : 'Connecting'}</span>
        <h1 className="stage-title">{p.game?.name ?? p.consoleName}</h1>
        <span className="stage-meta">{p.reconnecting ? p.detail : `${step?.label ?? 'Starting'}…`}</span>
        {!p.reconnecting && (
          <div className="connect-steps" aria-label={`Step ${p.stepIndex + 1} of ${STEPS.length}`}>
            {STEPS.map((s, i) => (
              <span key={s.state} className={`seg ${i < p.stepIndex ? 'done' : i === p.stepIndex ? 'active' : ''}`} />
            ))}
          </div>
        )}
        <div className="row" style={{ marginTop: 6 }}>
          <button className="btn secondary" onClick={p.onCancel}>
            Cancel
          </button>
          {!p.reconnecting && <span className="faint" style={{ fontSize: 13 }}>{p.detail}</span>}
        </div>
      </div>
    </div>
  )
}

/** The local time and how long this stream has been running, like the Xbox guide shows. */
function ToolbarClock({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    // Ticks on the minute, so the numbers change exactly when they should.
    let t: ReturnType<typeof setTimeout>
    const tick = () => {
      setNow(Date.now())
      t = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50)
    }
    t = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50)
    return () => clearTimeout(t)
  }, [])
  const mins = Math.floor((now - since) / 60_000)
  const played = mins < 1 ? 'just started' : mins < 60 ? `${mins} m` : `${Math.floor(mins / 60)} h ${mins % 60} m`
  return (
    <span className="toolbar-clock" title={`Streaming for ${played}`}>
      <b>{new Date(now).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</b>
      <span>{played}</span>
    </span>
  )
}

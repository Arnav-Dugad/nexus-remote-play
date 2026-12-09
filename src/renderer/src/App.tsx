import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ButtonHints } from './components/ButtonHints'
import { ShortcutsDialog } from './components/Shortcuts'
import { BatteryIndicator } from './components/Batteries'
import { FocusGlider, useTilt } from './components/Motion'
import { restoreGameAccent } from './components/GameAmbience'

restoreGameAccent()
import { CommandPalette } from './components/CommandPalette'
import { WhatsNew } from './components/WhatsNew'
import { Icon, NexusMark } from './components/Icon'
import { Glyph, type GlyphName } from './components/Glyph'
import { Modal } from './components/ui'
import { moveFocus, useGamepadNav, useInputMode } from './hooks/useGamepadNav'
import { nx } from './lib/bridge'
import { setUiSoundsEnabled } from './lib/sounds'
import { orderedConsoles, useStore, type Route } from './lib/store'
import { CapturesScreen } from './screens/Captures'
import { ProfileScreen } from './screens/Profile'
import { LibraryScreen } from './screens/Library'
import { GameScreen } from './screens/Game'
import { FriendsScreen } from './screens/Friends'
import { focusFriend } from './lib/friends'
import { OnScreenKeyboard } from './components/OnScreenKeyboard'
import { ReportProblem } from './components/ReportProblem'
import { accentPalette, applyAccent } from './lib/accent'
import { useProfile } from './lib/xbl'
import { HomeScreen } from './screens/Home'
import { Onboarding } from './screens/Onboarding'
import { SettingsScreen } from './screens/Settings'
import { StreamScreen } from './screens/Stream'

export const APP_NAME = 'Arnav Xbox Streaming'

// Three places. Everything else is either automatic or one click away (search, settings, profile).
const NAV: { route: Route; label: string; glyph: GlyphName }[] = [
  { route: 'home', label: 'Home', glyph: 'xbox-console-regular' },
  { route: 'library', label: 'Games', glyph: 'games-regular' },
  { route: 'friends', label: 'Friends', glyph: 'people-game-controller-regular' }
]

export function App() {
  const { route, navigate, account, toasts, dismissToast, deviceCode, setDeviceCode, update, fullscreen, paletteOpen, setPaletteOpen, settings, saveSettings, toast, refreshConsoles } = useStore()
  const navRef = useRef<HTMLElement>(null)
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null)
  const immersive = route === 'stream' || route === 'onboarding'
  // Re-measure the tab pill whenever the tabs come back (after a stream), the size changes or fonts load.
  const measurePill = useCallback(() => {
    const el = navRef.current?.querySelector<HTMLElement>('.tab[aria-current="page"]')
    setPill(el ? { left: el.offsetLeft, width: el.offsetWidth } : null)
  }, [])
  useLayoutEffect(measurePill, [route, immersive, fullscreen, settings?.uiScale, measurePill])
  useEffect(() => void performance.mark('nx-first-commit'), [])
  useLayoutEffect(() => void performance.mark('nx-layout'), [])
  useEffect(() => {
    window.addEventListener('resize', measurePill)
    void document.fonts?.ready.then(measurePill)
    return () => window.removeEventListener('resize', measurePill)
  }, [measurePill])
  // Every page opens at its top.
  useLayoutEffect(() => {
    document.querySelector('.content')?.scrollTo(0, 0)
  }, [route])

  const handlers = useMemo(
    () => ({
      back: () => {
        if (paletteOpen) setPaletteOpen(false)
        else if (document.querySelector('.modal, .lightbox')) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        else if (route !== 'home' && route !== 'onboarding') navigate('home')
      },
      prevSection: () => {
        const i = NAV.findIndex((n) => n.route === route)
        if (i > 0) navigate(NAV[i - 1].route)
      },
      nextSection: () => {
        const i = NAV.findIndex((n) => n.route === route)
        if (i >= 0 && i < NAV.length - 1) navigate(NAV[i + 1].route)
      },
      search: () => {
        if (route !== 'onboarding') setPaletteOpen(!paletteOpen)
      }
    }),
    [route, navigate, paletteOpen, setPaletteOpen]
  )
  useGamepadNav(route !== 'stream', handlers)
  const inputMode = useInputMode()
  useTilt(route !== 'stream')
  // With a controller, a new page starts with its first control focused (there is no pointer to aim).
  useEffect(() => {
    if (inputMode !== 'pad' || immersive) return
    const t = setTimeout(() => {
      if (!document.activeElement || document.activeElement === document.body) moveFocus('down')
    }, 80)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route])

  // Interface zoom: page zoom everywhere except the stream, where 100% keeps mouse look and overlays exact.
  const uiScale = settings?.uiScale ?? 1
  useEffect(() => {
    void nx().app.setZoom(route === 'stream' ? 1 : uiScale)
  }, [route, uiScale])
  // Interface sounds never play over a stream (the controller menu inside a stream stays silent).
  useEffect(() => setUiSoundsEnabled((settings?.uiSounds ?? true) && route !== 'stream'), [settings?.uiSounds, route])

  // Keep console status fresh (on, asleep, off) while Home or Consoles is open and the window is visible.
  useEffect(() => {
    if (!account.signedIn || route !== 'home') return
    const tick = () => {
      if (document.visibilityState === 'visible') void refreshConsoles(true, true)
    }
    const t = setInterval(tick, 45_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [account.signedIn, route, refreshConsoles])

  // Taskbar jump list: one "Play on" task per console, most relevant first.
  const { consoles, startStream } = useStore()
  const ordered = useMemo(() => (settings ? orderedConsoles(consoles, settings) : []), [consoles, settings])
  const jumpKey = ordered.map((c) => `${c.serverId}:${c.name}:${c.remotePlayEnabled}`).join('|')
  useEffect(() => {
    void nx().app.setJumpList(ordered.filter((c) => c.remotePlayEnabled).map((c) => ({ serverId: c.serverId, name: c.name })))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpKey])

  // Accent colour: Xbox green, or the player's Xbox profile colour made readable.
  const profileColor = useProfile(account.signedIn).data?.color
  useEffect(() => {
    applyAccent(settings?.display.accent === 'profile' && profileColor ? accentPalette(profileColor) : null)
  }, [settings?.display.accent, profileColor])

  // Development flows open pages that have no tab (Captures, Profile) through this event.
  useEffect(() => {
    const on = (e: Event) => {
      const r = (e as CustomEvent<string>).detail
      if (['home', 'library', 'friends', 'profile', 'captures', 'settings'].includes(r)) navigate(r as Route)
    }
    window.addEventListener('nx-dev-navigate', on)
    return () => window.removeEventListener('nx-dev-navigate', on)
  }, [navigate])

  // A friend notification was selected: show that friend (never interrupts a stream).
  useEffect(
    () =>
      nx().friends.onOpen((xuid) => {
        if (route === 'stream') return
        focusFriend(xuid)
        window.dispatchEvent(new CustomEvent('nx-friend-focus'))
        navigate('friends')
      }),
    [route, navigate]
  )

  // Actions from the jump list, at launch or while running. "play:" waits until consoles have loaded.
  const [launchAction, setLaunchAction] = useState<string | null>(null)
  useEffect(() => {
    void nx().app.takeLaunchAction().then((a) => a && setLaunchAction(a))
    return nx().app.onLaunchAction(setLaunchAction)
  }, [])
  useEffect(() => {
    if (!launchAction || route === 'onboarding') return
    if (launchAction.startsWith('page:')) {
      navigate(launchAction.slice(5) as Route)
      setLaunchAction(null)
      return
    }
    if (route === 'stream') {
      setLaunchAction(null)
      toast({ title: 'Already streaming', body: 'Disconnect first to play on another console.' })
      return
    }
    const target = consoles.find((c) => c.serverId === launchAction.slice(5))
    if (target) {
      setLaunchAction(null)
      startStream(target)
    }
  }, [launchAction, consoles, route, navigate, startStream, toast])
  // "?" shows every shortcut; F11 toggles full screen outside the stream (the stream handles its own).
  const [shortcuts, setShortcuts] = useState(false)
  useEffect(() => {
    const open = () => setShortcuts(true)
    const onKey = (e: KeyboardEvent) => {
      if (route === 'stream') return
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))
      if (e.key === 'F11') {
        e.preventDefault()
        void nx().app.setFullscreen(!fullscreen)
      } else if (e.key === '?' && !typing && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        setShortcuts((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('nx-shortcuts', open)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('nx-shortcuts', open)
    }
  }, [route, fullscreen])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || route === 'stream') return
      const step = e.key === '=' || e.key === '+' ? 0.1 : e.key === '-' ? -0.1 : e.key === '0' ? 0 : null
      if (step === null) return
      e.preventDefault()
      void saveSettings((s) => ({ ...s, uiScale: step === 0 ? 1 : Math.round(Math.min(1.5, Math.max(0.8, s.uiScale + step)) * 20) / 20 })).then((s) =>
        toast({ title: `Interface size ${Math.round(s.uiScale * 100)}%`, body: 'Ctrl + 0 resets', key: 'zoom' })
      )
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [route, saveSettings, toast])

  const cancelCode = useCallback(() => {
    void nx().auth.cancelSignIn()
    setDeviceCode(null)
  }, [setDeviceCode])

  return (
    <div className={`app route-${route} ${fullscreen ? 'fullscreen' : ''}`}>
      {/* While streaming the bar is empty (only Windows' own window buttons when not full screen). */}
      <header className="topbar">
        {route !== 'stream' && (
          <div className="brand">
            <NexusMark size={24} />
            <span className="brand-name">{APP_NAME}</span>
          </div>
        )}
        {!immersive && (
          <nav aria-label="Main" ref={navRef}>
            <span className="tab-pill" style={{ left: pill?.left ?? 0, width: pill?.width ?? 0, opacity: pill ? 1 : 0 }} aria-hidden />
            {NAV.map((n) => (
              <button key={n.route} className="tab" aria-current={route === n.route ? 'page' : undefined} onClick={() => navigate(n.route)}>
                <Glyph name={n.glyph} size={18} />
                {n.label}
              </button>
            ))}
          </nav>
        )}
        <div className="right">
          {route !== 'stream' && <BatteryIndicator />}
          {!immersive && (
            <button className="btn icon ghost top-icon" onClick={() => setPaletteOpen(true)} aria-label="Search" title="Search (Ctrl+K)">
              <Icon name="search" size={18} />
            </button>
          )}
          {!immersive && (
            <button className="btn icon ghost top-icon" aria-current={route === 'settings' ? 'page' : undefined} onClick={() => navigate('settings')} aria-label="Settings" title="Settings">
              <Icon name="settings" size={18} />
            </button>
          )}
          {update.state === 'downloaded' && !immersive && (
            <button className="btn sm primary update-ready" onClick={() => void nx().updates.install()} title={`Install version ${update.version} now`}>
              <Icon name="refresh" size={14} /> Restart to update
            </button>
          )}
          {update.state === 'available' && route !== 'stream' && (
            <button className="btn sm secondary" onClick={() => navigate('settings', { section: 'about' })}>
              <Icon name="download" size={14} /> Update {update.version}
            </button>
          )}
          {!immersive && (
            <button className="avatar-btn" aria-label={account.signedIn ? `Profile: ${account.gamertag ?? 'signed in'}` : 'Sign in'} title={account.gamertag ? `${account.gamertag}: profile and stats` : 'Account'} onClick={() => navigate(account.signedIn ? 'profile' : 'settings', account.signedIn ? undefined : { section: 'account' })}>
              {account.gamertag ? account.gamertag.slice(0, 1).toUpperCase() : <Icon name="user" size={16} />}
            </button>
          )}
        </div>
      </header>

      <main className="content" id="main">
        {route === 'home' && <HomeScreen />}
        {route === 'captures' && <CapturesScreen />}
        {route === 'profile' && <ProfileScreen />}
        {route === 'library' && <LibraryScreen />}
        {route === 'game' && <GameScreen />}
        {route === 'friends' && <FriendsScreen />}
        {route === 'settings' && <SettingsScreen />}
        {route === 'stream' && <StreamScreen />}
        {route === 'onboarding' && <Onboarding />}
      </main>

      {deviceCode && (
        <Modal
          title="Sign in with a code"
          onClose={cancelCode}
          actions={
            <>
              <button className="btn ghost" onClick={cancelCode}>
                Cancel
              </button>
              <button className="btn primary" onClick={() => void nx().app.openExternal(deviceCode.verificationUri)}>
                <Icon name="external" size={16} /> Open microsoft.com/link
              </button>
            </>
          }
        >
          <p>On any device, go to <strong style={{ color: 'var(--text-1)' }}>{deviceCode.verificationUri.replace(/^https:\/\//, '')}</strong> and enter this code:</p>
          <div className="row" style={{ justifyContent: 'center', padding: 'var(--s4) 0' }}>
            <span className="mono" style={{ fontSize: 32, letterSpacing: '0.18em', color: 'var(--text-1)', userSelect: 'text' }}>
              {deviceCode.userCode}
            </span>
            <button className="btn icon ghost" aria-label="Copy code" onClick={() => void navigator.clipboard.writeText(deviceCode.userCode)}>
              <Icon name="copy" size={16} />
            </button>
          </div>
          <div className="row faint" style={{ fontSize: 'var(--fs-13)' }}>
            <span className="spinner" /> Waiting for you to finish signing in. Your password is never seen by this app.
          </div>
        </Modal>
      )}

      <CommandPalette />
      <FocusGlider enabled={route !== 'stream'} />
      {shortcuts && <ShortcutsDialog onClose={() => setShortcuts(false)} />}
      <WhatsNew />
      {!immersive && <ButtonHints />}

      <ReportProblem />
      <OnScreenKeyboard />
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast" role="status">
            <div style={{ flex: 1 }}>
              <strong>{t.title}</strong>
              {t.body && <span className="muted">{t.body}</span>}
            </div>
            <button className="btn icon sm ghost" aria-label="Dismiss" onClick={() => dismissToast(t.id)}>
              <Icon name="close" size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

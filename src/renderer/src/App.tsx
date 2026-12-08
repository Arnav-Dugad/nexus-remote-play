import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CommandPalette } from './components/CommandPalette'
import { WhatsNew } from './components/WhatsNew'
import { Icon, NexusMark } from './components/Icon'
import { Modal } from './components/ui'
import { useGamepadNav } from './hooks/useGamepadNav'
import { nx } from './lib/bridge'
import { useStore, type Route } from './lib/store'
import { ConsolesScreen } from './screens/Consoles'
import { ControlsScreen } from './screens/Controls'
import { CapturesScreen } from './screens/Captures'
import { HomeScreen } from './screens/Home'
import { NetworkLab } from './screens/NetworkLab'
import { Onboarding } from './screens/Onboarding'
import { QualityStudio } from './screens/QualityStudio'
import { SettingsScreen } from './screens/Settings'
import { StreamScreen } from './screens/Stream'

export const APP_NAME = 'Arnav Xbox Streaming'

const NAV: { route: Route; label: string }[] = [
  { route: 'home', label: 'Home' },
  { route: 'consoles', label: 'Consoles' },
  { route: 'controls', label: 'Keyboard & mouse' },
  { route: 'captures', label: 'Captures' },
  { route: 'studio', label: 'Picture' },
  { route: 'network', label: 'Network' },
  { route: 'settings', label: 'Settings' }
]

export function App() {
  const { route, navigate, account, toasts, dismissToast, deviceCode, setDeviceCode, update, fullscreen, setPaletteOpen } = useStore()
  const navRef = useRef<HTMLElement>(null)
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null)
  useLayoutEffect(() => {
    const el = navRef.current?.querySelector<HTMLElement>('.tab[aria-current="page"]')
    setPill(el ? { left: el.offsetLeft, width: el.offsetWidth } : null)
  }, [route])
  const immersive = route === 'stream' || route === 'onboarding'

  const handlers = useMemo(
    () => ({
      back: () => {
        if (document.querySelector('.modal')) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        else if (route !== 'home' && route !== 'onboarding') navigate('home')
      },
      prevSection: () => {
        const i = NAV.findIndex((n) => n.route === route)
        if (i > 0) navigate(NAV[i - 1].route)
      },
      nextSection: () => {
        const i = NAV.findIndex((n) => n.route === route)
        if (i >= 0 && i < NAV.length - 1) navigate(NAV[i + 1].route)
      }
    }),
    [route, navigate]
  )
  useGamepadNav(route !== 'stream', handlers)

  const cancelCode = useCallback(() => {
    void nx().auth.cancelSignIn()
    setDeviceCode(null)
  }, [setDeviceCode])

  return (
    <div className={`app ${fullscreen ? 'fullscreen' : ''}`}>
      <header className="topbar">
        <div className="brand">
          <NexusMark size={24} />
          {APP_NAME}
        </div>
        {!immersive && (
          <nav aria-label="Main" ref={navRef}>
            <span className="tab-pill" style={{ left: pill?.left ?? 0, width: pill?.width ?? 0, opacity: pill ? 1 : 0 }} aria-hidden />
            {NAV.map((n) => (
              <button key={n.route} className="tab" aria-current={route === n.route ? 'page' : undefined} onClick={() => navigate(n.route)}>
                {n.label}
              </button>
            ))}
          </nav>
        )}
        <div className="right">
          {!immersive && (
            <button className="btn sm ghost" onClick={() => setPaletteOpen(true)} title="Search actions (Ctrl+K)">
              <Icon name="search" size={15} /> <span className="kbd">Ctrl K</span>
            </button>
          )}
          {update.state === 'available' && (
            <button className="btn sm secondary" onClick={() => navigate('settings', { section: 'updates' })}>
              <Icon name="download" size={14} /> Update {update.version}
            </button>
          )}
          {!immersive && (
            <button className="avatar-btn" aria-label={account.signedIn ? `Account: ${account.gamertag ?? 'signed in'}` : 'Sign in'} title={account.gamertag ?? 'Account'} onClick={() => navigate('settings', { section: 'account' })}>
              {account.gamertag ? account.gamertag.slice(0, 1).toUpperCase() : <Icon name="user" size={16} />}
            </button>
          )}
        </div>
      </header>

      <main className="content" id="main">
        {route === 'home' && <HomeScreen />}
        {route === 'consoles' && <ConsolesScreen />}
        {route === 'controls' && <ControlsScreen />}
        {route === 'captures' && <CapturesScreen />}
        {route === 'studio' && <QualityStudio />}
        {route === 'network' && <NetworkLab />}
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
      <WhatsNew />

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

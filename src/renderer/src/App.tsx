import { useCallback, useMemo } from 'react'
import { Icon, NexusMark, type IconName } from './components/Icon'
import { Modal } from './components/ui'
import { useGamepadNav } from './hooks/useGamepadNav'
import { nx } from './lib/bridge'
import { consoleTypeLabel, powerLabel, primaryConsole, useStore, type Route } from './lib/store'
import { ConsolesScreen } from './screens/Consoles'
import { HomeScreen } from './screens/Home'
import { NetworkLab } from './screens/NetworkLab'
import { Onboarding } from './screens/Onboarding'
import { QualityStudio } from './screens/QualityStudio'
import { SettingsScreen } from './screens/Settings'
import { StreamScreen } from './screens/Stream'

const NAV: { route: Route; label: string; icon: IconName }[] = [
  { route: 'home', label: 'Home', icon: 'home' },
  { route: 'consoles', label: 'Consoles', icon: 'console' },
  { route: 'studio', label: 'Quality Studio', icon: 'sparkle' },
  { route: 'network', label: 'Network Lab', icon: 'pulse' },
  { route: 'settings', label: 'Settings', icon: 'settings' }
]

const TITLES: Record<Route, string> = {
  home: 'Home',
  consoles: 'Consoles',
  studio: 'Quality Studio',
  network: 'Network Lab',
  settings: 'Settings',
  stream: 'Remote Play',
  onboarding: 'Welcome'
}

export function App() {
  const { route, navigate, account, toasts, dismissToast, deviceCode, setDeviceCode, update, fullscreen, streamTarget, consoles, settings, startStream } = useStore()
  const primary = primaryConsole(consoles, settings)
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
    <div className={`app ${immersive ? 'immersive' : ''} ${fullscreen ? 'fullscreen' : ''}`}>
      <header className="titlebar">
        <div className="wordmark">
          <NexusMark size={20} />
          NEXUS
        </div>
        <span className="crumb">/</span>
        <span className="crumb">{route === 'stream' && streamTarget ? streamTarget.name : TITLES[route]}</span>
        <div className="spacer" />
        <div className="tb-actions">
          {update.state === 'available' && (
            <button className="btn sm" onClick={() => navigate('settings', { section: 'updates' })}>
              <Icon name="download" size={14} /> Update {update.version}
            </button>
          )}
        </div>
      </header>

      {!immersive && (
        <nav className="sidebar" aria-label="Main">
          <div className="nav-group" style={{ paddingTop: 0 }}>Play</div>
          {NAV.slice(0, 2).map((n) => (
            <button key={n.route} className="nav-item" aria-current={route === n.route ? 'page' : undefined} onClick={() => navigate(n.route)}>
              <Icon name={n.icon} />
              {n.label}
            </button>
          ))}
          <div className="nav-group">Tune</div>
          {NAV.slice(2).map((n) => (
            <button key={n.route} className="nav-item" aria-current={route === n.route ? 'page' : undefined} onClick={() => navigate(n.route)}>
              <Icon name={n.icon} />
              {n.label}
            </button>
          ))}
          <div className="grow" />
          {primary && (
            <button className="console-status" onClick={() => (primary.remotePlayEnabled && primary.powerState !== 'Off' ? startStream(primary) : navigate('consoles'))} title="Start Remote Play">
              <span className={`dot ${powerLabel(primary.powerState).tone}`} />
              <span className="col" style={{ gap: 0, minWidth: 0, flex: 1 }}>
                <strong style={{ fontSize: 'var(--fs-13)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{primary.name}</strong>
                <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>
                  {powerLabel(primary.powerState).label} · {consoleTypeLabel(primary.consoleType)}
                </span>
              </span>
              <Icon name="play" size={14} style={{ color: 'var(--accent)' }} />
            </button>
          )}
          <button className="account-chip" style={{ cursor: 'pointer', textAlign: 'left', color: 'inherit' }} onClick={() => navigate('settings', { section: 'account' })}>
            <span className="avatar">{account.gamertag ? account.gamertag.slice(0, 1).toUpperCase() : <Icon name="user" size={16} />}</span>
            <span className="col" style={{ gap: 0, minWidth: 0 }}>
              <strong style={{ fontSize: 'var(--fs-13)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{account.signedIn ? account.gamertag ?? 'Signed in' : 'Not signed in'}</strong>
              <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>{account.signedIn ? 'Microsoft account' : 'Sign in to stream'}</span>
            </span>
          </button>
        </nav>
      )}

      <main className="content" id="main">
        {route === 'home' && <HomeScreen />}
        {route === 'consoles' && <ConsolesScreen />}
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
            <span className="spinner" /> Waiting for you to finish signing in. NEXUS never sees your password.
          </div>
        </Modal>
      )}

      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast" role="status">
            <Icon name={t.tone === 'danger' || t.tone === 'warn' ? 'alert' : t.tone === 'ok' ? 'check' : 'info'} size={16} style={{ color: t.tone === 'danger' ? 'var(--danger)' : t.tone === 'warn' ? 'var(--warn)' : t.tone === 'ok' ? 'var(--ok)' : 'var(--info)', marginTop: 2 }} />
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

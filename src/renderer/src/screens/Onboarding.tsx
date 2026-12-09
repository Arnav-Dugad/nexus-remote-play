import { useEffect } from 'react'
import { ConsoleVisual, useBrandAsset } from '../components/Artwork'
import { Icon, NexusMark } from '../components/Icon'
import { SignInPanel } from '../components/SignIn'
import { consoleTypeLabel, powerLabel, primaryConsole, useStore } from '../lib/store'

/**
 * First run, in two screens: sign in, then play. Controllers, hardware, network and stream settings
 * are found and chosen automatically, so there is nothing else to set up.
 */
export function Onboarding() {
  const s = useStore()
  const backdrop = useBrandAsset('hero-series-x')
  const primary = primaryConsole(s.consoles, s.settings)

  // Signed in: look for consoles straight away.
  useEffect(() => {
    if (s.account.signedIn && !s.consoles.length && !s.consolesLoading) void s.refreshConsoles(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.account.signedIn])

  const finish = async (play: boolean) => {
    await s.saveSettings((x) => ({ ...x, onboardingComplete: true }))
    if (play && primary) s.startStream(primary)
    else s.navigate('home')
  }

  return (
    <div className="onboard">
      {backdrop && (
        <div className="onboard-bg" aria-hidden>
          <img src={backdrop} alt="" />
        </div>
      )}
      <section className="onboard-panel" key={s.account.signedIn ? 'ready' : 'signin'}>
        {!s.account.signedIn ? (
          <>
            <NexusMark size={52} />
            <h1>Play your Xbox on this PC.</h1>
            <p className="muted">Sign in with the Microsoft account that's on your console. That's all the setup there is.</p>
            <SignInPanel />
            <p className="faint onboard-note">An independent app, not affiliated with Microsoft or Xbox. It connects only to your own consoles, the way the Xbox app does.</p>
          </>
        ) : s.consolesLoading && !s.consoles.length ? (
          <>
            <h1>Finding your Xbox…</h1>
            <div className="row muted">
              <span className="spinner" /> Looking for consoles on {s.account.gamertag ?? 'your account'}
            </div>
          </>
        ) : primary ? (
          <>
            <div className="onboard-console">
              <ConsoleVisual consoleType={primary.consoleType} on={primary.powerState === 'On'} size={150} glow={false} />
            </div>
            <span className="eyebrow">You're ready, {s.account.gamertag}</span>
            <h1>{primary.name}</h1>
            <p className="muted">
              {consoleTypeLabel(primary.consoleType)} · {powerLabel(primary.powerState).label}
              {s.consoles.length > 1 ? ` · and ${s.consoles.length - 1} more` : ''}
            </p>
            <div className="row" style={{ gap: 10 }}>
              <button className="btn primary xl" onClick={() => void finish(true)} disabled={!primary.remotePlayEnabled || primary.powerState === 'Off'} autoFocus>
                <Icon name="play" size={18} /> Play now
              </button>
              <button className="btn secondary xl" onClick={() => void finish(false)}>
                Go to Home
              </button>
            </div>
            {!primary.remotePlayEnabled && <p className="onboard-warn">Turn on Remote features on the Xbox: Settings › Devices & connections › Remote features.</p>}
          </>
        ) : (
          <>
            <h1>No Xbox found yet</h1>
            <p className="muted">{s.consolesError ?? 'On your Xbox, sign in with this account and turn on Settings › Devices & connections › Remote features.'}</p>
            <div className="row" style={{ gap: 10 }}>
              <button className="btn primary xl" onClick={() => void s.refreshConsoles(true)}>
                <Icon name="refresh" size={18} /> Search again
              </button>
              <button className="btn secondary xl" onClick={() => void finish(false)}>
                Go to Home
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}

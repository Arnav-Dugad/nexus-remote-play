import { useState } from 'react'
import type { ConsoleInfo, PowerCommand } from '../../../shared/types'
import { ConsoleVisual } from '../components/Artwork'
import { Icon } from '../components/Icon'
import { SignInPanel } from '../components/SignIn'
import { fmt, Modal } from '../components/ui'
import { nx } from '../lib/bridge'
import { consoleTypeLabel, orderedConsoles, powerLabel, useStore } from '../lib/store'
import { runningOn, streamingIssues, useNowPlaying, useXboxStatus } from '../lib/xbl'
import { setupChecks } from '../lib/setupCheck'

export function ConsolesScreen() {
  const s = useStore()
  const list = orderedConsoles(s.consoles, s.settings)
  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Consoles</h1>
          <p>Every Xbox on your account with remote features turned on.</p>
        </div>
        {s.account.signedIn && (
          <button className="btn secondary" onClick={() => void s.refreshConsoles(true)} disabled={s.consolesLoading}>
            {s.consolesLoading ? <span className="spinner" /> : <Icon name="refresh" size={16} />} Refresh
          </button>
        )}
      </div>

      {!s.account.signedIn ? (
        <section className="card" style={{ padding: 28 }}>
          <h2 style={{ marginBottom: 16 }}>Sign in to see your consoles</h2>
          <SignInPanel />
        </section>
      ) : s.consolesLoading && !list.length ? (
        <div className="console-cards">
          {[0, 1].map((i) => (
            <div key={i} className="skeleton" style={{ height: 230 }} />
          ))}
        </div>
      ) : (
        <>
          {s.consolesError && <p style={{ color: 'var(--danger)' }}>{s.consolesError}</p>}
          <div className="console-cards stagger">
            {list.map((c, i) => (
              <ConsoleCard key={c.serverId} c={c} i={i} />
            ))}
          </div>
          {list.length === 0 && !s.consolesError && <p className="muted">No consoles on this account yet. Follow the steps below on your Xbox, then refresh.</p>}
        </>
      )}

      {s.account.signedIn && <SetupCheck />}

      <section>
        <h2 className="rail-title">Can't connect?</h2>
        <div className="grid cols-2" style={{ gap: 40 }}>
          <ol className="muted" style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 10, lineHeight: 1.5 }}>
            <li>
              On the Xbox, open <strong style={{ color: '#fff' }}>Settings › Devices & connections › Remote features</strong> and turn on remote features.
            </li>
            <li>
              Set <strong style={{ color: '#fff' }}>Power mode</strong> to Sleep, so the console can be woken from anywhere.
            </li>
            <li>Sign in on the console with the same Microsoft account, and make it your home Xbox.</li>
            <li>
              Under Remote features, choose <strong style={{ color: '#fff' }}>Test remote play</strong>.
            </li>
          </ol>
          <ol start={5} className="muted" style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 10, lineHeight: 1.5 }}>
            <li>For play from another country, the console's router should show Open or Moderate NAT.</li>
            <li>Connect the console with Ethernet if you can.</li>
            <li>If a console shows as unavailable, it may be updating or streaming elsewhere. Wait a minute and refresh.</li>
            <li>Still stuck? Open Network and export a diagnostic report.</li>
          </ol>
        </div>
      </section>
    </div>
  )
}

function ConsoleCard({ c, i }: { c: ConsoleInfo; i: number }) {
  const s = useStore()
  const [busy, setBusy] = useState<PowerCommand | null>(null)
  const [confirm, setConfirm] = useState<PowerCommand | null>(null)
  const p = powerLabel(c.powerState)
  const fav = s.settings.favoriteConsoleId === c.serverId
  const last = s.history.find((h) => h.consoleId === c.serverId)
  const running = runningOn(c, useNowPlaying(s.account.signedIn).data, s.consoles)
  const usedPct = c.storage?.total ? Math.round(((c.storage.total - (c.storage.free ?? 0)) / c.storage.total) * 100) : null

  const power = async (cmd: PowerCommand) => {
    setConfirm(null)
    setBusy(cmd)
    const r = await nx().consoles.power(c.serverId, cmd)
    setBusy(null)
    const verb = cmd === 'WakeUp' ? 'Waking' : cmd === 'TurnOff' ? 'Turning off' : 'Restarting'
    s.toast(r.ok ? { title: `${verb} ${c.name}`, tone: 'ok' } : { title: 'That didn’t work', body: r.error.message, tone: 'danger' })
    if (r.ok) setTimeout(() => void s.refreshConsoles(true), cmd === 'WakeUp' ? 12000 : 5000)
  }

  return (
    <section className="console-card" style={{ ['--i' as string]: i }}>
      <div className="art">
        <ConsoleVisual consoleType={c.consoleType} on={c.powerState === 'On'} size={180} glow={false} />
      </div>
      <div className="body">
        <div className="row between">
          <span className="status-line">
            <span className={`dot ${p.tone}`} />
            {p.label}
          </span>
          <button
            className="btn icon sm ghost"
            aria-label={fav ? 'Remove favourite' : 'Make favourite'}
            aria-pressed={fav}
            title={fav ? 'Favourite' : 'Make favourite'}
            style={{ color: fav ? '#fff' : undefined }}
            onClick={() => void s.saveSettings((x) => ({ ...x, favoriteConsoleId: fav ? null : c.serverId }))}
          >
            <Icon name="star" size={16} stroke={fav ? 2.4 : 1.75} />
          </button>
        </div>
        <div>
          <h2 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</h2>
          <span className="muted" style={{ fontSize: 14 }}>
            {consoleTypeLabel(c.consoleType)}
            {last ? ` · played ${fmt.ago(last.startedAt)}` : ''}
          </span>
          {running && (
            <span className="console-running">
              <i className="np-live" aria-hidden /> Playing <b>{running.name}</b>
              {running.detail ? <span className="muted"> · {running.detail}</span> : null}
            </span>
          )}
        </div>
        {usedPct !== null && (
          <div className="col" style={{ gap: 6 }}>
            <div className="progress">
              <div style={{ width: `${usedPct}%`, background: '#fff' }} />
            </div>
            <span className="faint" style={{ fontSize: 12 }}>
              {fmt.bytes(c.storage!.free)} free of {fmt.bytes(c.storage!.total)}
            </span>
          </div>
        )}
        {!c.remotePlayEnabled && <span style={{ color: 'var(--warn)', fontSize: 13 }}>Remote Play is off on this console.</span>}
        <div className="row wrap" style={{ marginTop: 'auto' }}>
          <button className="btn primary" disabled={!c.remotePlayEnabled || c.powerState === 'Off'} onClick={() => s.startStream(c)}>
            <Icon name="play" size={14} /> Play
          </button>
          {c.powerState !== 'On' && (
            <button className="btn secondary" disabled={!!busy || !c.wakeSupported} onClick={() => void power('WakeUp')} title={c.wakeSupported ? '' : 'Remote wake needs Sleep power mode and remote features'}>
              {busy === 'WakeUp' ? <span className="spinner" /> : <Icon name="power" size={15} />} Wake
            </button>
          )}
          {c.powerState === 'On' && (
            <>
              <button className="btn secondary" disabled={!!busy} onClick={() => setConfirm('Reboot')}>
                {busy === 'Reboot' ? <span className="spinner" /> : <Icon name="refresh" size={15} />} Restart
              </button>
              <button className="btn ghost" disabled={!!busy} onClick={() => setConfirm('TurnOff')}>
                {busy === 'TurnOff' ? <span className="spinner" /> : <Icon name="power" size={15} />} Turn off
              </button>
            </>
          )}
        </div>
      </div>
      {confirm && (
        <Modal
          title={confirm === 'TurnOff' ? `Turn off ${c.name}?` : `Restart ${c.name}?`}
          onClose={() => setConfirm(null)}
          actions={
            <>
              <button className="btn ghost" onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button className="btn primary" onClick={() => void power(confirm)}>
                {confirm === 'TurnOff' ? 'Turn off' : 'Restart'}
              </button>
            </>
          }
        >
          <p>Anyone playing on it will be interrupted and unsaved progress may be lost.{confirm === 'TurnOff' ? ' In Sleep power mode you can wake it again from here.' : ''}</p>
        </Modal>
      )}
    </section>
  )
}

/** Everything Remote Play needs, checked automatically; open when something needs fixing. */
function SetupCheck() {
  const s = useStore()
  const status = useXboxStatus().data
  const checks = setupChecks({ signedIn: s.account.signedIn, consoles: s.consoles, consolesLoading: s.consolesLoading, status, streamingIssues: streamingIssues(status).map((i) => i.service), probe: s.probe })
  const problems = checks.filter((c) => c.state === 'fail' || c.state === 'warn')
  const pending = checks.some((c) => c.state === 'pending')
  const [open, setOpen] = useState<boolean | null>(null)
  const blocking = problems.some((p) => p.state === 'fail')
  const expanded = open ?? blocking
  return (
    <section className={`setup-check ${problems.length ? 'has-problems' : ''}`} aria-label="Setup check">
      <button className="setup-head" onClick={() => setOpen(!expanded)} aria-expanded={expanded}>
        <span className={`setup-icon ${problems.some((p) => p.state === 'fail') ? 'fail' : problems.length ? 'warn' : pending ? 'pending' : 'ok'}`} aria-hidden>
          <Icon name={problems.length ? 'alert' : 'check'} size={16} />
        </span>
        <strong>
          {pending && !problems.length
            ? 'Checking your setup…'
            : blocking
              ? `${problems.length} thing${problems.length === 1 ? '' : 's'} to fix for Remote Play`
              : problems.length
                ? `Ready for Remote Play · ${problems.length} note${problems.length === 1 ? '' : 's'}`
                : 'Everything is ready for Remote Play'}
        </strong>
        <Icon name="chevronDown" size={16} style={{ marginLeft: 'auto', transform: expanded ? 'rotate(180deg)' : undefined, transition: 'transform 160ms' }} />
      </button>
      {expanded && (
        <ul className="setup-list">
          {checks.map((c) => (
            <li key={c.id} className={c.state}>
              <span className="setup-icon" aria-hidden>
                {c.state === 'pending' ? <span className="spinner" /> : <Icon name={c.state === 'ok' ? 'check' : 'alert'} size={14} />}
              </span>
              <span className="txt">
                <strong>{c.label}</strong>
                <span>{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

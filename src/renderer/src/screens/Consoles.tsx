import { useState } from 'react'
import type { ConsoleInfo, PowerCommand } from '../../../shared/types'
import { Icon } from '../components/Icon'
import { SignInPanel } from '../components/SignIn'
import { Callout, Card, fmt, Modal } from '../components/ui'
import { nx } from '../lib/bridge'
import { consoleTypeLabel, orderedConsoles, powerLabel, useStore } from '../lib/store'
import { ConsoleVisual } from '../components/Artwork'

export function ConsolesScreen() {
  const s = useStore()
  const list = orderedConsoles(s.consoles, s.settings)
  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Consoles</h1>
          <p>Every Xbox signed in with this Microsoft account that has remote features enabled.</p>
        </div>
        {s.account.signedIn && (
          <button className="btn" onClick={() => void s.refreshConsoles(true)} disabled={s.consolesLoading}>
            {s.consolesLoading ? <span className="spinner" /> : <Icon name="refresh" size={16} />} Refresh
          </button>
        )}
      </div>

      {!s.account.signedIn ? (
        <Card title="Sign in" icon="user">
          <SignInPanel />
        </Card>
      ) : (
        <>
          {s.consolesError && <Callout tone="danger">{s.consolesError}</Callout>}
          <div className="grid cols-2">
            {list.map((c) => (
              <ConsoleCard key={c.serverId} c={c} />
            ))}
          </div>
          {!s.consolesLoading && list.length === 0 && !s.consolesError && (
            <Card>
              <div className="empty">
                <Icon name="console" size={32} />
                <h2>No consoles on this account</h2>
                <p>Follow the checklist below on your Xbox, then refresh.</p>
              </div>
            </Card>
          )}
        </>
      )}

      <Card title="Troubleshooting" icon="info">
        <div className="grid cols-2" style={{ gap: 'var(--s6)' }}>
          <ol className="muted" style={{ margin: 0, paddingLeft: 'var(--s5)', display: 'flex', flexDirection: 'column', gap: 'var(--s2)' }}>
            <li>On the Xbox: Settings › Devices & connections › Remote features › <strong>Enable remote features</strong>.</li>
            <li>Set Power mode to <strong>Sleep</strong> so Arnav Xbox Streaming can wake the console from anywhere.</li>
            <li>Sign in to the console with the same Microsoft account you use in Arnav Xbox Streaming, and make it your home Xbox.</li>
            <li>Under Remote features, select <strong>Test remote play</strong> to check the console's network.</li>
          </ol>
          <ol start={5} className="muted" style={{ margin: 0, paddingLeft: 'var(--s5)', display: 'flex', flexDirection: 'column', gap: 'var(--s2)' }}>
            <li>For streaming from another country, the console's router should report Open or Moderate NAT.</li>
            <li>Connect the console with Ethernet; Wi-Fi on the console side affects every remote session.</li>
            <li>If a console shows as unavailable, it may be in a game update or another stream. Wait a minute and refresh.</li>
            <li>Still stuck? Run Network Lab and export a diagnostic report.</li>
          </ol>
        </div>
      </Card>
    </div>
  )
}

function ConsoleCard({ c }: { c: ConsoleInfo }) {
  const s = useStore()
  const [busy, setBusy] = useState<PowerCommand | null>(null)
  const [confirm, setConfirm] = useState<PowerCommand | null>(null)
  const p = powerLabel(c.powerState)
  const fav = s.settings.favoriteConsoleId === c.serverId
  const last = s.history.find((h) => h.consoleId === c.serverId)

  const power = async (cmd: PowerCommand) => {
    setConfirm(null)
    setBusy(cmd)
    const r = await nx().consoles.power(c.serverId, cmd)
    setBusy(null)
    const verb = cmd === 'WakeUp' ? 'Wake' : cmd === 'TurnOff' ? 'Turn off' : 'Restart'
    s.toast(r.ok ? { title: `${verb} command sent to ${c.name}`, tone: 'ok' } : { title: `${verb} failed`, body: r.error.message, tone: 'danger' })
    if (r.ok) setTimeout(() => void s.refreshConsoles(true), cmd === 'WakeUp' ? 12000 : 5000)
  }

  return (
    <section className="card media-card">
      <div className="media">
        <ConsoleVisual consoleType={c.consoleType} on={c.powerState === 'On'} size={200} />
        <div className="overlay-badges">
          <span className={`badge ${p.tone}`}>
            <span className={`dot ${p.tone}`} />
            {p.label}
          </span>
          <button
            className="btn icon sm ghost"
            aria-label={fav ? 'Remove favorite' : 'Mark as favorite'}
            aria-pressed={fav}
            style={{ color: fav ? 'var(--warn)' : undefined }}
            onClick={() => void s.saveSettings((x) => ({ ...x, favoriteConsoleId: fav ? null : c.serverId }))}
          >
            <Icon name="star" size={16} />
          </button>
        </div>
      </div>
      <div className="body">
        <div>
          <h2 style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</h2>
          <span className="muted" style={{ fontSize: 'var(--fs-13)' }}>
            {consoleTypeLabel(c.consoleType)}
            {c.storage?.total ? ` · ${fmt.bytes(c.storage.free)} free of ${fmt.bytes(c.storage.total)}` : ''}
          </span>
        </div>
        {c.storage?.total ? (
          <div className="progress" title="Storage used" aria-label="Storage used">
            <div style={{ width: `${Math.round(((c.storage.total - (c.storage.free ?? 0)) / c.storage.total) * 100)}%`, background: 'var(--viz-2)' }} />
          </div>
        ) : null}
        <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>
          {last ? `Last streamed ${fmt.ago(last.startedAt)} · ${fmt.ms(last.summary.medianRttMs)} ms median RTT` : 'Not streamed from this PC yet'}
        </span>
        {!c.remotePlayEnabled && <Callout tone="warn">Remote Play is disabled on this console.</Callout>}
        <div className="row wrap" style={{ marginTop: 'auto' }}>
          <button className="btn primary" disabled={!c.remotePlayEnabled || c.powerState === 'Off'} onClick={() => s.startStream(c)}>
            <Icon name="play" size={16} /> Stream
          </button>
          {c.powerState !== 'On' && (
            <button className="btn" disabled={!!busy || !c.wakeSupported} onClick={() => void power('WakeUp')} title={c.wakeSupported ? '' : 'Remote wake needs Sleep power mode and remote features enabled'}>
              {busy === 'WakeUp' ? <span className="spinner" /> : <Icon name="power" size={16} />} Wake
            </button>
          )}
          {c.powerState === 'On' && (
            <>
              <button className="btn ghost" disabled={!!busy} onClick={() => setConfirm('Reboot')}>
                {busy === 'Reboot' ? <span className="spinner" /> : <Icon name="refresh" size={16} />} Restart
              </button>
              <button className="btn ghost danger" disabled={!!busy} onClick={() => setConfirm('TurnOff')}>
                {busy === 'TurnOff' ? <span className="spinner" /> : <Icon name="power" size={16} />} Turn off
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
          <p>Anyone playing on the console will be interrupted and unsaved progress may be lost.{confirm === 'TurnOff' ? ' In Sleep power mode you can wake it again from Arnav Xbox Streaming.' : ''}</p>
        </Modal>
      )}
    </section>
  )
}

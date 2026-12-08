import { useEffect } from 'react'
import { allProfiles } from '../../../shared/profiles'
import type { ConsoleInfo } from '../../../shared/types'
import { Icon } from '../components/Icon'
import { SignInPanel } from '../components/SignIn'
import { Callout, Card, Field, fmt, Segmented, Select, StatTile, Switch } from '../components/ui'
import { nx } from '../lib/bridge'
import { consoleTypeLabel, powerLabel, primaryConsole, useStore } from '../lib/store'

/** Abstract console glyph (original artwork, not a product image). */
export function ConsoleArt({ type, on }: { type: string; on: boolean }) {
  const tall = /SeriesX/i.test(type)
  return (
    <svg width="120" height="140" viewBox="0 0 120 140" aria-hidden>
      <defs>
        <linearGradient id="cg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1d2324" />
          <stop offset="1" stopColor="#0e1112" />
        </linearGradient>
      </defs>
      {tall ? (
        <>
          <rect x="30" y="10" width="60" height="122" rx="8" fill="url(#cg)" stroke="#2a3132" />
          <ellipse cx="60" cy="22" rx="22" ry="6" fill="#0a0c0d" stroke="#232a2b" />
          <circle cx="40" cy="118" r="3" fill={on ? '#2fb872' : '#3a4243'} />
        </>
      ) : (
        <>
          <rect x="14" y="48" width="92" height="56" rx="8" fill="url(#cg)" stroke="#2a3132" />
          <circle cx="86" cy="76" r="12" fill="#0a0c0d" stroke="#232a2b" />
          <circle cx="26" cy="92" r="3" fill={on ? '#2fb872' : '#3a4243'} />
        </>
      )}
    </svg>
  )
}

function greeting(): string {
  const h = new Date().getHours()
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export function HomeScreen() {
  const s = useStore()
  const { account, settings, consoles, consolesLoading, consolesError, profile, probe, history } = s
  const primary = primaryConsole(consoles, settings)

  useEffect(() => {
    if (account.signedIn && !probe && !s.probing) void s.runProbe(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account.signedIn])

  const lastSession = history[0]

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>
            {greeting()}
            {account.gamertag ? `, ${account.gamertag}` : ''}
          </h1>
          <p>{account.signedIn ? 'Your Xbox is one click away.' : 'Sign in with the Microsoft account linked to your Xbox to begin.'}</p>
        </div>
        {account.signedIn && (
          <button className="btn ghost" onClick={() => void s.refreshConsoles(true)} disabled={consolesLoading}>
            <Icon name="refresh" size={16} /> Refresh
          </button>
        )}
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.7fr) minmax(300px, 1fr)', alignItems: 'start' }}>
        <div className="col" style={{ gap: 'var(--s4)' }}>
          {!account.signedIn ? (
            <Card>
              <div className="row" style={{ gap: 'var(--s8)', alignItems: 'center', padding: 'var(--s3)' }}>
                <ConsoleArt type="XboxSeriesX" on={false} />
                <div className="col" style={{ flex: 1, gap: 'var(--s4)' }}>
                  <div>
                    <span className="eyebrow">Get started</span>
                    <h2 style={{ marginTop: 'var(--s1)' }}>Connect your Microsoft account</h2>
                  </div>
                  <SignInPanel compact />
                </div>
              </div>
            </Card>
          ) : consolesLoading && !consoles.length ? (
            <Card>
              <div className="empty">
                <span className="spinner lg" />
                Looking for your consoles…
              </div>
            </Card>
          ) : primary ? (
            <HeroConsole c={primary} />
          ) : (
            <Card>
              <div className="empty">
                <Icon name="console" size={32} />
                <h2>No consoles found</h2>
                <p style={{ maxWidth: 460 }}>{consolesError ?? 'This account has no Xbox with remote features enabled.'}</p>
                <button className="btn" onClick={() => s.navigate('consoles')}>
                  Troubleshooting
                </button>
              </div>
            </Card>
          )}

          <Card title="Recent sessions" icon="clock" actions={history.length > 0 && <button className="btn sm ghost" onClick={() => s.navigate('network')}>View all</button>}>
            {history.length === 0 ? (
              <p className="faint">Sessions you play appear here with their measured latency and stability.</p>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Console</th>
                    <th>When</th>
                    <th>Duration</th>
                    <th>Median RTT</th>
                    <th>Stream</th>
                    <th>Stability</th>
                  </tr>
                </thead>
                <tbody>
                  {history.slice(0, 5).map((h) => (
                    <tr key={h.id}>
                      <td>{h.consoleName}</td>
                      <td className="muted">{fmt.ago(h.startedAt)}</td>
                      <td className="muted">{fmt.duration(h.endedAt - h.startedAt)}</td>
                      <td>{fmt.ms(h.summary.medianRttMs)} ms</td>
                      <td className="muted">{h.summary.resolution}</td>
                      <td>
                        <span className={`badge ${(h.summary.stabilityScore ?? 0) >= 80 ? 'ok' : (h.summary.stabilityScore ?? 0) >= 55 ? 'warn' : 'danger'}`}>{h.summary.stabilityScore ?? '—'}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>

        <div className="col" style={{ gap: 'var(--s4)' }}>
          <Card title="Network health" icon="pulse" actions={<button className="btn sm ghost" onClick={() => s.navigate('network')}>Network Lab</button>}>
            {!account.signedIn ? (
              <p className="faint">Available after sign-in.</p>
            ) : s.probing && !probe ? (
              <div className="row faint">
                <span className="spinner" /> Measuring…
              </div>
            ) : probe ? (
              <div className="col" style={{ gap: 'var(--s4)' }}>
                <div className="grid cols-2">
                  <StatTile label="Latency to streaming region" value={fmt.ms(probe.tcpRttMedianMs)} unit="ms" />
                  <StatTile label="Variation" value={fmt.ms(probe.tcpRttJitterMs, 1)} unit="ms" />
                </div>
                <div className="row muted" style={{ fontSize: 'var(--fs-13)' }}>
                  <Icon name={probe.connectionType === 'wifi' ? 'wifi' : 'ethernet'} size={16} />
                  {probe.connectionType === 'wifi' ? `Wi-Fi ${probe.wifi?.band ?? ''} · signal ${probe.wifi?.signalPct ?? '—'}%` : probe.connectionType === 'ethernet' ? 'Wired Ethernet' : 'Connection type unknown'}
                </div>
                {lastSession && (
                  <div className="row muted" style={{ fontSize: 'var(--fs-13)' }}>
                    <Icon name="console" size={16} /> Last session: {fmt.ms(lastSession.summary.medianRttMs)} ms to console, stability {lastSession.summary.stabilityScore ?? '—'}
                  </div>
                )}
                {probe.connectionType === 'wifi' && (probe.wifi?.signalPct ?? 100) < 60 && <Callout tone="warn">Weak Wi-Fi signal. Move closer to the router or use Ethernet for steadier streaming.</Callout>}
              </div>
            ) : (
              <button className="btn sm" onClick={() => void s.runProbe(false)}>
                Measure now
              </button>
            )}
          </Card>

          <Card title="Quick settings" icon="sliders">
            <div className="col" style={{ gap: 'var(--s2)' }}>
              <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>Streaming profile</span>
              <Select
                label="Streaming profile"
                value={profile.id}
                options={allProfiles(settings.customProfiles).map((p) => ({ value: p.id, label: p.name }))}
                onChange={(v) => void s.saveSettings((x) => ({ ...x, activeProfileId: v }))}
              />
              <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>{profile.description}</span>
            </div>
            <div style={{ marginTop: 'var(--s2)' }}>
              <Field title="Performance overlay">
                <Segmented
                  label="Overlay level"
                  value={settings.display.overlayLevel}
                  options={[
                    { value: 'off', label: 'Off' },
                    { value: 'minimal', label: 'Min' },
                    { value: 'detailed', label: 'Detail' },
                    { value: 'engineering', label: 'Eng' }
                  ]}
                  onChange={(v) => void s.saveSettings((x) => ({ ...x, display: { ...x.display, overlayLevel: v } }))}
                />
              </Field>
              <Field title="Start in fullscreen">
                <Switch label="Start in fullscreen" checked={settings.display.startFullscreen} onChange={(v) => void s.saveSettings((x) => ({ ...x, display: { ...x.display, startFullscreen: v } }))} />
              </Field>
              <Field title="Keyboard & mouse" description="Map to a virtual controller">
                <Switch label="Keyboard and mouse" checked={settings.controller.keyboardMouse} onChange={(v) => void s.saveSettings((x) => ({ ...x, controller: { ...x.controller, keyboardMouse: v } }))} />
              </Field>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

function HeroConsole({ c }: { c: ConsoleInfo }) {
  const s = useStore()
  const p = powerLabel(c.powerState)
  const canStream = c.remotePlayEnabled && c.powerState !== 'Off'
  const wake = async () => {
    const r = await nx().consoles.power(c.serverId, 'WakeUp')
    s.toast(r.ok ? { title: 'Wake request sent', body: 'The console usually takes 10–20 seconds to come online.', tone: 'ok' } : { title: 'Could not wake console', body: r.error.message, tone: 'danger' })
    if (r.ok) setTimeout(() => void s.refreshConsoles(true), 12000)
  }
  return (
    <section className="card" style={{ padding: 0, overflow: 'hidden', position: 'relative' }}>
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(600px 240px at 85% 0%, rgba(47,184,114,0.10), transparent 70%)', pointerEvents: 'none' }} />
      <div className="row" style={{ padding: 'var(--s8)', gap: 'var(--s8)', alignItems: 'center', position: 'relative' }}>
        <ConsoleArt type={c.consoleType} on={c.powerState === 'On'} />
        <div className="col" style={{ flex: 1, gap: 'var(--s4)', minWidth: 0 }}>
          <div className="col" style={{ gap: 'var(--s1)' }}>
            <div className="row">
              <span className={`badge ${p.tone}`}>
                <span className={`dot ${p.tone}`} />
                {p.label}
              </span>
              {s.settings.favoriteConsoleId === c.serverId && (
                <span className="badge">
                  <Icon name="star" size={12} /> Favorite
                </span>
              )}
            </div>
            <h1 style={{ fontSize: 'var(--fs-32)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</h1>
            <span className="muted">{consoleTypeLabel(c.consoleType)} · {s.profile.name} profile</span>
          </div>
          {!c.remotePlayEnabled && <Callout tone="warn">Remote Play is disabled on this console. On the Xbox, open Settings › Devices & connections › Remote features.</Callout>}
          <div className="row wrap">
            <button className="btn primary lg" disabled={!canStream || !s.account.signedIn} onClick={() => s.startStream(c)} autoFocus>
              <Icon name="play" size={18} /> Start Remote Play
            </button>
            {c.powerState !== 'On' && c.wakeSupported && (
              <button className="btn lg" onClick={() => void wake()}>
                <Icon name="power" size={18} /> Wake
              </button>
            )}
            <button className="btn lg ghost" onClick={() => s.navigate('consoles')}>
              Manage
            </button>
          </div>
          {c.powerState === 'Off' && <span className="faint" style={{ fontSize: 'var(--fs-13)' }}>The console is fully off. Turn on Sleep power mode on the Xbox so it can be woken remotely.</span>}
        </div>
      </div>
    </section>
  )
}

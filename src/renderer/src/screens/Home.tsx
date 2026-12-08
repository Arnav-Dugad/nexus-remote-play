import { useEffect } from 'react'
import { allProfiles } from '../../../shared/profiles'
import type { ConsoleInfo, SessionRecord } from '../../../shared/types'
import { ConsoleVisual, HeroBackdrop, useBrandAsset } from '../components/Artwork'
import { Sparkline } from '../components/Charts'
import { Icon } from '../components/Icon'
import { SignInPanel } from '../components/SignIn'
import { Callout, Card, Field, fmt, Segmented, Select, Switch } from '../components/ui'
import { nx } from '../lib/bridge'
import { consoleTypeLabel, powerLabel, primaryConsole, useStore } from '../lib/store'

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

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <span className="eyebrow">{new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</span>
          <h1 style={{ marginTop: 'var(--s1)' }}>
            {greeting()}
            {account.gamertag ? <span style={{ color: 'var(--text-2)' }}>, {account.gamertag}</span> : ''}
          </h1>
        </div>
        {account.signedIn && (
          <button className="btn ghost" onClick={() => void s.refreshConsoles(true)} disabled={consolesLoading}>
            {consolesLoading ? <span className="spinner" /> : <Icon name="refresh" size={16} />} Refresh
          </button>
        )}
      </div>

      {!account.signedIn ? (
        <section className="hero">
          <HeroBackdrop tone="idle" />
          <div className="hero-body">
            <div className="col" style={{ gap: 'var(--s5)', flex: 1, maxWidth: 520 }}>
              <span className="eyebrow">Get started</span>
              <h1 className="hero-title">Play your Xbox from anywhere.</h1>
              <p className="muted" style={{ fontSize: 'var(--fs-16)' }}>Sign in with the Microsoft account that is signed in on your console. Your password never touches NEXUS.</p>
              <SignInPanel compact />
            </div>
            <ConsoleVisual consoleType="XboxSeriesX" on={false} size={300} />
          </div>
        </section>
      ) : consolesLoading && !consoles.length ? (
        <section className="hero">
          <HeroBackdrop tone="idle" />
          <div className="hero-body" style={{ justifyContent: 'center' }}>
            <div className="empty">
              <span className="spinner lg" />
              Looking for your consoles…
            </div>
          </div>
        </section>
      ) : primary ? (
        <HeroConsole c={primary} />
      ) : (
        <section className="hero">
          <HeroBackdrop tone="idle" />
          <div className="hero-body">
            <div className="col" style={{ gap: 'var(--s4)', flex: 1 }}>
              <span className="eyebrow">No consoles yet</span>
              <h1 className="hero-title">Let's find your Xbox.</h1>
              <p className="muted" style={{ maxWidth: 520 }}>{consolesError ?? 'This account has no Xbox with remote features enabled. On the console, open Settings › Devices & connections › Remote features.'}</p>
              <div className="row">
                <button className="btn primary" onClick={() => void s.refreshConsoles(true)}>
                  <Icon name="refresh" size={16} /> Search again
                </button>
                <button className="btn" onClick={() => s.navigate('consoles')}>
                  Troubleshooting
                </button>
              </div>
            </div>
            <ConsoleVisual consoleType="XboxSeriesX" on={false} size={260} />
          </div>
        </section>
      )}

      {account.signedIn && <StatStrip last={history[0]} />}

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.7fr) minmax(300px, 1fr)', alignItems: 'start' }}>
        <Card title="Recent sessions" icon="clock" actions={history.length > 0 && <button className="btn sm ghost" onClick={() => s.navigate('network')}>Network Lab</button>}>
          {history.length === 0 ? (
            <div className="empty" style={{ padding: 'var(--s8) var(--s4)' }}>
              <Icon name="chart" size={28} style={{ color: 'var(--text-3)' }} />
              <span>Sessions you play appear here with their measured latency, resolution and stability.</span>
            </div>
          ) : (
            <div className="col" style={{ gap: 'var(--s2)' }}>
              {history.slice(0, 5).map((h) => (
                <SessionRow key={h.id} h={h} />
              ))}
            </div>
          )}
        </Card>

        <div className="col" style={{ gap: 'var(--s4)' }}>
          <Card title="Network health" icon="pulse" actions={<button className="btn sm ghost" onClick={() => s.navigate('network')}>Details</button>}>
            {!account.signedIn ? (
              <p className="faint">Available after sign-in.</p>
            ) : s.probing && !probe ? (
              <div className="row faint">
                <span className="spinner" /> Measuring…
              </div>
            ) : probe ? (
              <div className="col" style={{ gap: 'var(--s3)' }}>
                <div className="row" style={{ gap: 'var(--s3)' }}>
                  <div className="icon-tile">
                    <Icon name={probe.connectionType === 'wifi' ? 'wifi' : 'ethernet'} size={18} />
                  </div>
                  <div className="col" style={{ gap: 0 }}>
                    <strong>{probe.connectionType === 'wifi' ? `Wi-Fi · ${probe.wifi?.band ?? ''}` : probe.connectionType === 'ethernet' ? 'Ethernet' : 'Unknown link'}</strong>
                    <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>{probe.connectionType === 'wifi' ? `Signal ${probe.wifi?.signalPct ?? '—'}% · ${probe.wifi?.radioType ?? ''}` : 'Wired connection'}</span>
                  </div>
                </div>
                <div className="kv">
                  <span>Xbox service latency</span>
                  <strong className="num">{fmt.ms(probe.tcpRttMedianMs)} ms</strong>
                </div>
                <div className="kv">
                  <span>Variation</span>
                  <strong className="num">{probe.tcpRttJitterMs === null ? '—' : `±${fmt.ms(probe.tcpRttJitterMs, 0)} ms`}</strong>
                </div>
                <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>Service latency is to Microsoft's signaling region; your stream goes directly to the console when possible.</span>
                {probe.connectionType === 'wifi' && (probe.wifi?.signalPct ?? 100) < 60 && <Callout tone="warn">Weak Wi-Fi signal. Move closer to the router or use Ethernet.</Callout>}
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
              <Field title="Overlay">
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
              <Field title="Keyboard & mouse" description="Auto: on when no controller is connected">
                <Segmented
                  label="Keyboard and mouse mode"
                  value={settings.controller.kbmMode}
                  options={[
                    { value: 'off', label: 'Off' },
                    { value: 'auto', label: 'Auto' },
                    { value: 'on', label: 'On' }
                  ]}
                  onChange={(v) => void s.saveSettings((x) => ({ ...x, controller: { ...x.controller, kbmMode: v } }))}
                />
              </Field>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

function StatStrip({ last }: { last: SessionRecord | undefined }) {
  const tone = (v: number | null | undefined) => ((v ?? 0) >= 80 ? 'var(--ok)' : (v ?? 0) >= 55 ? 'var(--warn)' : 'var(--danger)')
  const received = last?.summary.resolutionsSeen?.[0]?.resolution ?? last?.summary.resolution
  const tiles = [
    { icon: 'clock' as const, label: 'Last session', value: last ? fmt.ago(last.startedAt) : '—', sub: last ? fmt.duration(last.endedAt - last.startedAt) : 'No sessions yet' },
    { icon: 'pulse' as const, label: 'Median round trip', value: last ? `${fmt.ms(last.summary.medianRttMs)} ms` : '—', sub: last ? `p95 ${fmt.ms(last.summary.p95RttMs)} ms` : 'Measured in-stream' },
    { icon: 'monitor' as const, label: 'Stream received', value: received ? received.replace('x', '×') : '—', sub: last ? `${last.summary.codec}${last.summary.requestedTier ? ` · asked ${last.summary.requestedTier}` : ''}` : 'Resolution and codec' },
    { icon: 'shield' as const, label: 'Stability', value: last?.summary.stabilityScore ?? '—', sub: last ? `${fmt.pct(last.summary.lossPct, 2)} loss`.replace('—', '0%') : 'Jitter, loss, drops', color: last ? tone(last.summary.stabilityScore) : undefined }
  ]
  return (
    <div className="grid cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="card stat-card">
          <div className="row" style={{ gap: 'var(--s2)', color: 'var(--text-3)' }}>
            <Icon name={t.icon} size={15} />
            <span style={{ fontSize: 'var(--fs-12)' }}>{t.label}</span>
          </div>
          <span className="stat-value" style={{ color: t.color }}>
            {t.value}
          </span>
          <span className="faint" style={{ fontSize: 'var(--fs-12)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.sub}</span>
        </div>
      ))}
    </div>
  )
}

function SessionRow({ h }: { h: SessionRecord }) {
  const score = h.summary.stabilityScore ?? 0
  return (
    <div className="session-row">
      <div className="col" style={{ gap: 0, minWidth: 0, flex: 1 }}>
        <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.consoleName}</strong>
        <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>
          {fmt.ago(h.startedAt)} · {fmt.duration(h.endedAt - h.startedAt)} · {(h.summary.resolutionsSeen?.[0]?.resolution ?? h.summary.resolution).replace('x', '×')}
        </span>
      </div>
      <Sparkline values={h.timeline.map((p) => p.rtt ?? 0)} width={120} height={28} label={`Round-trip time during the session on ${new Date(h.startedAt).toLocaleString()}`} />
      <span className="num" style={{ width: 64, textAlign: 'right', fontSize: 'var(--fs-13)' }}>{fmt.ms(h.summary.medianRttMs)} ms</span>
      <span className={`badge ${score >= 80 ? 'ok' : score >= 55 ? 'warn' : 'danger'}`} style={{ width: 44, justifyContent: 'center' }}>
        {h.summary.stabilityScore ?? '—'}
      </span>
    </div>
  )
}

function HeroConsole({ c }: { c: ConsoleInfo }) {
  const s = useStore()
  const platformLogo = useBrandAsset('logo-platform')
  const p = powerLabel(c.powerState)
  const canStream = c.remotePlayEnabled && c.powerState !== 'Off'
  const on = c.powerState === 'On'
  const wake = async () => {
    const r = await nx().consoles.power(c.serverId, 'WakeUp')
    s.toast(r.ok ? { title: 'Wake request sent', body: 'The console usually takes 10–20 seconds to come online.', tone: 'ok' } : { title: 'Could not wake console', body: r.error.message, tone: 'danger' })
    if (r.ok) setTimeout(() => void s.refreshConsoles(true), 12000)
  }
  return (
    <section className="hero">
      <HeroBackdrop tone={on ? 'ok' : c.powerState === 'ConnectedStandby' ? 'warn' : 'idle'} />
      <div className="hero-body">
        <div className="col" style={{ flex: 1, gap: 'var(--s5)', minWidth: 0 }}>
          <div className="row" style={{ gap: 'var(--s2)' }}>
            <span className={`badge ${p.tone}`}>
              <span className={`dot ${p.tone}`} />
              {p.label}
            </span>
            {s.settings.favoriteConsoleId === c.serverId && (
              <span className="badge">
                <Icon name="star" size={12} /> Favorite
              </span>
            )}
            {platformLogo && <img src={platformLogo} alt="" style={{ height: 18, opacity: 0.85 }} />}
          </div>
          <div className="col" style={{ gap: 'var(--s2)' }}>
            <h1 className="hero-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {c.name}
            </h1>
            <div className="row wrap" style={{ gap: 'var(--s2)' }}>
              <span className="chip">
                <Icon name="console" size={14} /> {consoleTypeLabel(c.consoleType)}
              </span>
              <span className="chip">
                <Icon name="bolt" size={14} /> {s.profile.name}
              </span>
              <span className="chip">
                <Icon name="monitor" size={14} /> {s.profile.settings.resolution === '1080p-hq' ? '1080p HQ' : s.profile.settings.resolution} requested
              </span>
              {c.storage?.free !== undefined && (
                <span className="chip">
                  <Icon name="layers" size={14} /> {fmt.bytes(c.storage.free)} free
                </span>
              )}
            </div>
          </div>
          {!c.remotePlayEnabled && <Callout tone="warn">Remote Play is disabled on this console. On the Xbox, open Settings › Devices & connections › Remote features.</Callout>}
          <div className="row wrap">
            <button className="btn primary xl" disabled={!canStream} onClick={() => s.startStream(c)} autoFocus>
              <Icon name="play" size={20} /> Start Remote Play
            </button>
            {!on && c.wakeSupported && (
              <button className="btn lg" onClick={() => void wake()}>
                <Icon name="power" size={18} /> Wake
              </button>
            )}
            <button className="btn lg ghost" onClick={() => s.navigate('consoles')}>
              Manage
            </button>
          </div>
          {c.powerState === 'Off' && <span className="faint" style={{ fontSize: 'var(--fs-13)' }}>The console is fully off. Set Power mode to Sleep on the Xbox so it can be woken remotely.</span>}
        </div>
        <ConsoleVisual consoleType={c.consoleType} on={on} size={320} />
      </div>
    </section>
  )
}

import { useEffect } from 'react'
import type { ConsoleInfo } from '../../../shared/types'
import { ConsoleVisual, consoleKind, useBrandAsset, type BrandSlot } from '../components/Artwork'
import { Icon, type IconName } from '../components/Icon'
import { SignInPanel } from '../components/SignIn'
import { fmt } from '../components/ui'
import { nx } from '../lib/bridge'
import { consoleTypeLabel, orderedConsoles, powerLabel, primaryConsole, useStore, type Route } from '../lib/store'

function greeting(): string {
  const h = new Date().getHours()
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

const HERO_FOR_KIND = { tower: 'hero-series-x', compact: 'hero-series-s', classic: null } as const

/** Stage backdrop: the console's product photo when provided, otherwise the console art on black. */
function StageMedia({ consoleType, on }: { consoleType: string; on: boolean }) {
  const slot = HERO_FOR_KIND[consoleKind(consoleType)] as BrandSlot | null
  const photo = useBrandAsset(slot)
  if (photo) return <img className="stage-media" src={photo} alt="" />
  return (
    <div className="stage-art">
      <ConsoleVisual consoleType={consoleType} on={on} size={380} />
    </div>
  )
}

export function HomeScreen() {
  const s = useStore()
  const { account, settings, consoles, consolesLoading, consolesError, history, probe } = s
  const primary = primaryConsole(consoles, settings)

  useEffect(() => {
    if (account.signedIn && !probe && !s.probing) void s.runProbe(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account.signedIn])

  return (
    <div className="page">
      {!account.signedIn ? (
        <section className="stage">
          <StageMedia consoleType="XboxSeriesX" on={false} />
          <div className="stage-scrim" />
          <div className="stage-content">
            <h1 className="stage-title">Play your Xbox on this PC.</h1>
            <p className="stage-meta">Sign in with the Microsoft account that's on your console.</p>
            <SignInPanel compact />
          </div>
        </section>
      ) : consolesLoading && !consoles.length ? (
        <section className="stage">
          <div className="stage-content" style={{ justifyContent: 'center', alignItems: 'flex-start' }}>
            <span className="spinner lg" />
            <span className="stage-meta">Finding your consoles…</span>
          </div>
        </section>
      ) : primary ? (
        <Stage c={primary} />
      ) : (
        <section className="stage">
          <StageMedia consoleType="XboxSeriesX" on={false} />
          <div className="stage-scrim" />
          <div className="stage-content">
            <h1 className="stage-title">No console found</h1>
            <p className="stage-meta">{consolesError ?? 'On your Xbox, turn on Settings › Devices & connections › Remote features.'}</p>
            <div className="row">
              <button className="btn primary xl" onClick={() => void s.refreshConsoles(true)}>
                Search again
              </button>
              <button className="btn secondary xl" onClick={() => s.navigate('consoles')}>
                Help
              </button>
            </div>
          </div>
        </section>
      )}

      <section>
        <h2 className="rail-title">
          {greeting()}
          {account.gamertag ? `, ${account.gamertag}` : ''}
        </h2>
        <div className="tiles">
          <Tile slot="tile-controls" icon="keyboard" title="Keyboard & mouse" sub="Play without a controller" to="controls" />
          <Tile slot="tile-quality" icon="sparkle" title="Picture" sub="Sharpening and upscaling" to="studio" />
          <Tile slot="tile-network" icon="pulse" title="Network" sub={probe?.tcpRttMedianMs ? `${Math.round(probe.tcpRttMedianMs)} ms to Xbox servers` : 'Check your connection'} to="network" />
          <Tile slot="tile-consoles" icon="console" title="Consoles" sub={consoles.length ? `${consoles.length} on this account` : 'Wake, restart, manage'} to="consoles" />
        </div>
      </section>

      {consoles.length > 1 && (
        <section>
          <h2 className="rail-title">Your consoles</h2>
          <div className="tiles">
            {orderedConsoles(consoles, settings).map((c) => (
              <button key={c.serverId} className="console-tile" onClick={() => (c.remotePlayEnabled && c.powerState !== 'Off' ? s.startStream(c) : s.navigate('consoles'))}>
                <div className="art">
                  <ConsoleVisual consoleType={c.consoleType} on={c.powerState === 'On'} size={170} glow={false} />
                </div>
                <div className="info">
                  <strong>{c.name}</strong>
                  <span className="faint" style={{ fontSize: 13 }}>
                    {powerLabel(c.powerState).label} · {consoleTypeLabel(c.consoleType)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {history.length > 0 && (
        <section>
          <div className="row between">
            <h2 className="rail-title">Recent sessions</h2>
            <button className="btn sm ghost" onClick={() => s.navigate('network')}>
              See all
            </button>
          </div>
          <div className="rows">
            {history.slice(0, 4).map((h) => (
              <div key={h.id} className="row-item">
                <span style={{ flex: 1, fontWeight: 600 }}>{h.consoleName}</span>
                <span className="muted" style={{ width: 140 }}>
                  {fmt.ago(h.startedAt)}
                </span>
                <span className="muted" style={{ width: 90 }}>
                  {fmt.duration(h.endedAt - h.startedAt)}
                </span>
                <span className="muted num" style={{ width: 110 }}>
                  {(h.summary.resolutionsSeen?.[0]?.resolution ?? h.summary.resolution).replace('x', '×')}
                </span>
                <span className="num" style={{ width: 70, textAlign: 'right' }}>
                  {fmt.ms(h.summary.medianRttMs)} ms
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function Tile({ slot, icon, title, sub, to }: { slot: BrandSlot; icon: IconName; title: string; sub: string; to: Route }) {
  const { navigate } = useStore()
  const img = useBrandAsset(slot)
  return (
    <button className="tile" onClick={() => navigate(to)}>
      {img ? (
        <img src={img} alt="" />
      ) : (
        <span className="tile-icon">
          <Icon name={icon} size={30} />
        </span>
      )}
      <span className="tile-scrim" />
      <span className="tile-text">
        <strong>{title}</strong>
        <span>{sub}</span>
      </span>
    </button>
  )
}

function Stage({ c }: { c: ConsoleInfo }) {
  const s = useStore()
  const on = c.powerState === 'On'
  const p = powerLabel(c.powerState)
  const canStream = c.remotePlayEnabled && c.powerState !== 'Off'
  const last = s.history.find((h) => h.consoleId === c.serverId)
  const wake = async () => {
    const r = await nx().consoles.power(c.serverId, 'WakeUp')
    s.toast(r.ok ? { title: 'Waking your console', body: 'It usually takes 10–20 seconds.', tone: 'ok' } : { title: 'Could not wake the console', body: r.error.message, tone: 'danger' })
    if (r.ok) setTimeout(() => void s.refreshConsoles(true), 12000)
  }
  const meta = [consoleTypeLabel(c.consoleType), s.profile.name, c.storage?.free !== undefined ? `${fmt.bytes(c.storage.free)} free` : null].filter(Boolean).join('  ·  ')
  return (
    <section className="stage">
      <StageMedia consoleType={c.consoleType} on={on} />
      <div className="stage-scrim" />
      <div className="stage-content">
        <span className="status-line">
          <span className={`dot ${p.tone}`} />
          {p.label}
        </span>
        <h1 className="stage-title">{c.name}</h1>
        <p className="stage-meta">{meta}</p>
        {!c.remotePlayEnabled && (
          <p className="stage-meta" style={{ color: 'var(--warn)' }}>
            Remote Play is off on this console: Settings › Devices & connections › Remote features.
          </p>
        )}
        <div className="row wrap" style={{ marginTop: 6 }}>
          <button className="btn primary xl" disabled={!canStream} onClick={() => s.startStream(c)} autoFocus>
            <Icon name="play" size={18} /> Play
          </button>
          {!on && c.wakeSupported && (
            <button className="btn secondary xl" onClick={() => void wake()}>
              <Icon name="power" size={18} /> Wake
            </button>
          )}
          <button className="btn secondary xl" onClick={() => s.navigate('consoles')}>
            Manage
          </button>
        </div>
        {last && (
          <p className="faint" style={{ fontSize: 13 }}>
            Last played {fmt.ago(last.startedAt)} · {fmt.ms(last.summary.medianRttMs)} ms · {(last.summary.resolutionsSeen?.[0]?.resolution ?? last.summary.resolution).replace('x', '×')}
          </p>
        )}
      </div>
    </section>
  )
}

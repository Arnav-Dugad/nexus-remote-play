import { useEffect, useMemo, useRef, useState } from 'react'
import type { AchievementInfo, ConsoleInfo, TitleInfo } from '../../../shared/types'
import { ConsoleVisual, consoleKind, useBrandAsset, type BrandSlot } from '../components/Artwork'
import { AchievementArt } from '../components/AchievementArt'
import { Glyph } from '../components/Glyph'
import { Icon } from '../components/Icon'
import { SignInPanel } from '../components/SignIn'
import { GameAmbience } from '../components/GameAmbience'
import { fmt, Modal } from '../components/ui'
import { SetupIssues } from '../components/SetupIssues'
import { nx } from '../lib/bridge'
import { playGame } from '../lib/play'
import { gameKey, openGame } from '../lib/gameNav'
import { adviseSession } from '../lib/advisor'
import { focusFriend, showMessages } from '../lib/friends'
import { renderSessionCard, saveCard } from '../lib/shareCard'
import { recordPlaytime } from '../lib/playLog'
import { clearBaselines, newUnlocks, sessionBaselines } from '../lib/sessionUnlocks'
import { runningOn, useFriends, useInbox, useNowPlaying, useRecentTitles } from '../lib/xbl'
import { artUrl } from '../lib/text'
import { consoleTypeLabel, orderedConsoles, powerLabel, primaryConsole, useStore } from '../lib/store'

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
  const { account, settings, consoles, consolesLoading, consolesError, probe } = s
  const primary = primaryConsole(consoles, settings)
  const [recentLead, setLead] = useState<TitleInfo | null>(null)
  // What is running on the console right now (its own presence), refreshed every 30 seconds.
  const nowPlaying = useNowPlaying(account.signedIn).data
  const recentTitles = useRecentTitles(account.signedIn).data
  const running = useMemo<TitleInfo | null>(() => {
    if (!primary || primary.powerState !== 'On') return null
    const np = runningOn(primary, nowPlaying, consoles)
    if (!np) return null
    const known = recentTitles?.find((t) => t.titleId === np.titleId)
    return { ...(known ?? { titleId: np.titleId, name: np.name, devices: [] }), name: known?.name ?? np.name, detail: np.detail } as TitleInfo & { detail?: string }
  }, [primary, consoles, nowPlaying, recentTitles])
  const lead = running ?? recentLead

  useEffect(() => {
    if (account.signedIn && !probe && !s.probing) void s.runProbe(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account.signedIn])

  return (
    <div className={`page home ${lead?.image ? 'themed' : ''}`}>
      {account.signedIn && <GameAmbience game={lead} enabled />}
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
        <section className="stage skeleton" aria-busy="true" aria-label="Finding your consoles">
          <div className="stage-content">
            <div className="skeleton" style={{ width: 90, height: 14, background: '#2a2a2a' }} />
            <div className="skeleton" style={{ width: 420, height: 52, background: '#2a2a2a' }} />
            <div className="skeleton" style={{ width: 260, height: 16, background: '#2a2a2a' }} />
            <div className="skeleton" style={{ width: 150, height: 52, background: '#2a2a2a' }} />
          </div>
        </section>
      ) : primary ? (
        <Stage c={primary} running={running} />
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

            </div>
          </div>
        </section>
      )}

      {account.signedIn && <SetupIssues />}
      {s.lastSession && <SummarySheet />}

      {account.signedIn && <RecentGames primary={primary} onLoaded={(g) => setLead(g[0] ?? null)} />}
      {account.signedIn && <FriendsRail />}
    </div>
  )
}

function Stage({ c, running }: { c: ConsoleInfo; running: (TitleInfo & { detail?: string }) | null }) {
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
  const meta = [consoleTypeLabel(c.consoleType), c.storage?.free !== undefined ? `${fmt.bytes(c.storage.free)} free` : null].filter(Boolean).join('  ·  ')
  const others = orderedConsoles(s.consoles, s.settings).filter((x) => x.serverId !== c.serverId)
  return (
    <section className="stage">
      <StageMedia consoleType={c.consoleType} on={on} />
      <div className="stage-scrim" />
      <div className="stage-content">
        <span className="status-line">
          <span className={`dot ${s.consolesLoading ? '' : p.tone}`} />
          {s.consolesLoading ? 'Checking status…' : p.label}
        </span>
        {running && (
          <div className="stage-np" role="status">
            <span className="np-art">{running.image ? <img src={artUrl(running.image, 160)} alt="" /> : running.name.slice(0, 1)}</span>
            <span className="np-text">
              <small>
                <i className="np-live" aria-hidden /> Playing now on this Xbox
              </small>
              <strong>{running.name}</strong>
              {running.detail && <span>{running.detail}</span>}
            </span>
          </div>
        )}
        <h1 className="stage-title">{c.name}</h1>
        {others.length > 0 && (
          <div className="console-switch" role="group" aria-label="Other consoles">
            {others.map((o) => (
              <button key={o.serverId} className="chip" onClick={() => void s.saveSettings((x) => ({ ...x, favoriteConsoleId: o.serverId }))}>
                <Glyph name={consoleKind(o.consoleType) === 'classic' ? 'xbox-one-console-regular' : 'xbox-console-regular'} size={16} />
                {o.name}
                <span className={`dot ${powerLabel(o.powerState).tone}`} />
              </button>
            ))}
          </div>
        )}
        <p className="stage-meta">{meta}</p>
        {!c.remotePlayEnabled && (
          <p className="stage-meta" style={{ color: 'var(--warn)' }}>
            Remote Play is off on this console: Settings › Devices & connections › Remote features.
          </p>
        )}
        <div className="row wrap" style={{ marginTop: 6 }}>
          <button className="btn primary xl" disabled={!canStream} onClick={() => s.startStream(c, running)} autoFocus title={running ? `Stream ${running.name} from ${c.name}` : undefined}>
            <Icon name="play" size={18} /> {running ? 'Resume' : 'Play'}
          </button>
          {!on && c.wakeSupported && (
            <button className="btn secondary xl" onClick={() => void wake()}>
              <Icon name="power" size={18} /> Wake
            </button>
          )}
          <ConsoleMenu c={c} />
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

/** Shown after a session ends: how it went, at a glance. */
function SummarySheet() {
  const s = useStore()
  const r = s.lastSession!
  const sum = r.summary
  const received = (sum.resolutionsSeen?.[0]?.resolution ?? sum.resolution).replace('x', '×')
  const score = sum.stabilityScore ?? null
  const verdict = score === null ? 'Session ended' : score >= 85 ? 'Smooth session' : score >= 60 ? 'Mostly smooth' : 'Rough connection'
  const c = s.consoles.find((x) => x.serverId === r.consoleId)
  // Stream settings are automatic, so advice that would switch a profile is left out.
  const advice = adviseSession(r, { connection: s.probe?.connectionType ?? 'unknown', band: s.probe?.wifi?.band, profiles: [] }).filter((a) => !a.action)
  // Achievements unlocked while streaming: compared now and again 20 s later (Xbox Live can lag).
  const [unlocks, setUnlocks] = useState<(AchievementInfo & { game: string })[]>([])
  useEffect(() => {
    const bases = sessionBaselines()
    if (!bases.length) return
    let live = true
    const check = () =>
      void Promise.all(bases.map((b) => nx().titles.achievements(b.titleId, true).then((r) => (r.ok ? newUnlocks(b.ids, r.value.list).map((a) => ({ ...a, game: b.name })) : [])))).then((lists) => live && setUnlocks(lists.flat()))
    check()
    const t = setTimeout(check, 20_000)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [r.id])
  const unlockedG = unlocks.reduce((n, a) => n + a.gamerscore, 0)
  // A picture of this session (game, time, picture, round trip, stability) to paste anywhere.
  const recent = useRecentTitles().data
  const [sharing, setSharing] = useState(false)
  const share = async () => {
    setSharing(true)
    try {
      const css = getComputedStyle(document.documentElement)
      const game = sum.title ?? null
      const t = game ? recent?.find((x) => x.name.toLowerCase() === game.toLowerCase()) : undefined
      const b64 = await renderSessionCard({
        game,
        image: t?.image,
        verdict,
        durationMs: r.endedAt - r.startedAt,
        resolution: sum.resolutionsSeen?.[0]?.resolution ?? sum.resolution,
        rttMs: sum.medianRttMs,
        stability: score,
        accent: css.getPropertyValue('--accent').trim() || '#13873b',
        accentText: css.getPropertyValue('--accent-text').trim() || '#45d27a',
        unlocks: unlocks.length ? { count: unlocks.length, gamerscore: unlockedG } : undefined
      })
      const copied = await saveCard(b64, game ? `${game} session` : 'Session')
      s.toast({ title: 'Session card ready', body: copied ? 'Saved to Captures and copied: paste it anywhere with Ctrl+V.' : 'Saved to Captures.', tone: 'ok' })
    } catch (e) {
      s.toast({ title: 'Could not make the card', body: (e as Error).message, tone: 'danger' })
    } finally {
      setSharing(false)
    }
  }
  return (
    <section className="summary-sheet" aria-label="Last session summary">
      <div>
        <div className="lbl" style={{ marginTop: 0, marginBottom: 6 }}>
          Just now · {r.consoleName}
        </div>
        <div className="big" style={{ fontSize: 26 }}>
          {verdict}
        </div>
        {unlocks.length > 0 && (
          <div className="session-unlocks" role="status">
            <span className="lbl" style={{ margin: 0 }}>
              Unlocked this session · +{unlockedG} G
            </span>
            <ul>
              {unlocks.slice(0, 4).map((a) => (
                <li key={`${a.game}-${a.id}`} title={`${a.description} (${a.game})`}>
                  <span className="icon"><AchievementArt a={a} size={14} px={64} /></span>
                  <span>{a.name}</span>
                  {a.gamerscore > 0 && <b>{a.gamerscore} G</b>}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="row" style={{ marginTop: 14 }}>
          {c && (
            <button className="btn primary" onClick={() => (s.setLastSession(null), s.startStream(c))}>
              <Icon name="play" size={14} /> Play again
            </button>
          )}
          <button className="btn secondary" disabled={sharing} onClick={() => void share()}>
            <Icon name="camera" size={14} /> {sharing ? 'Making card…' : 'Share'}
          </button>
          <button className="btn ghost" onClick={() => (clearBaselines(), s.setLastSession(null))}>
            Dismiss
          </button>
        </div>
      </div>
      <div>
        <div className="big">{fmt.duration(r.endedAt - r.startedAt)}</div>
        <div className="lbl">played</div>
      </div>
      <div>
        <div className="big">{fmt.ms(sum.medianRttMs)} ms</div>
        <div className="lbl">median round trip</div>
      </div>
      <div>
        <div className="big">{received}</div>
        <div className="lbl">picture received</div>
      </div>
      <div>
        <div className="big" style={{ color: score === null ? undefined : score >= 85 ? 'var(--ok)' : score >= 60 ? 'var(--warn)' : 'var(--danger)' }}>{score ?? '—'}</div>
        <div className="lbl">stability · {fmt.pct(sum.lossPct, 2)} loss</div>
      </div>
      <div className="advice">
        {advice.map((a, i) => (
          <div key={i} className={`advice-line ${a.tone}`}>
            <Icon name={a.tone === 'good' ? 'check' : a.tone === 'warn' ? 'alert' : 'info'} size={15} />
            <span>{a.text}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

/** The user's recently played console games (Xbox title history). Hidden when unavailable. */
/** Who is online and what they are playing; refreshed every minute while Home is open. */
function FriendsRail() {
  const { navigate } = useStore()
  const friends = useFriends(true, 60_000).data
  const unread = useInbox(true, 120_000).data?.unread ?? 0
  if (!friends?.length) return null
  const online = friends.filter((f) => f.online).length
  return (
    <section>
      <div className="row between">
        <h2 className="rail-title">
          <Glyph name="people-game-controller-regular" size={22} /> Friends <span className="rail-count">{online ? `${online} online` : 'nobody online'}</span>
        </h2>
        <div className="row" style={{ gap: 6 }}>
          <button
            className="btn sm ghost"
            onClick={() => {
              showMessages()
              navigate('friends')
            }}
          >
            <Icon name="message" size={14} /> Messages
            {unread > 0 && (
              <span className="seg-badge">
                {unread}
                <span className="sr-only"> unread</span>
              </span>
            )}
          </button>
          <button className="btn sm ghost" onClick={() => navigate('friends')}>
            See all
          </button>
        </div>
      </div>
      <div className="friend-rail stagger">
        {friends.slice(0, 24).map((f, i) => (
          <button
            key={f.xuid}
            className={`friend ${f.online ? 'online' : ''}`}
            style={{ ['--i' as string]: Math.min(i, 10) }}
            title={`${f.gamertag}: ${f.status}`}
            onClick={() => {
              focusFriend(f.xuid)
              navigate('friends')
            }}
          >
            <span className="pic">
              {f.picture ? <img src={artUrl(f.picture, 128)} alt="" loading="lazy" /> : f.gamertag.slice(0, 1).toUpperCase()}
              {f.online && <i className={`presence ${f.playing ? 'playing' : ''}`} />}
              {f.favorite && <Icon name="star" size={11} className="fav" />}
            </span>
            <strong>{f.gamertag}</strong>
            <span className={f.playing ? 'playing' : ''}>{f.status}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

function RecentGames({ primary, onLoaded }: { primary: ConsoleInfo | null; onLoaded: (games: TitleInfo[]) => void }) {
  const s = useStore()
  const recent = useRecentTitles()
  const games = recent.data ?? (recent.loading ? null : [])
  useEffect(() => {
    if (recent.data) {
      onLoaded(recent.data)
      recordPlaytime(recent.data) // daily totals, for "this week on Xbox"
    }
  }, [recent.data])
  if (games === null)
    return (
      <section>
        <h2 className="rail-title">
        <Glyph name="games-regular" size={22} /> Recently played
      </h2>
        <div className="game-rail">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="skeleton" style={{ aspectRatio: '1' }} />
          ))}
        </div>
      </section>
    )
  if (!games.length) return null
  const play = (g: TitleInfo) => playGame(s, primary, g)
  return (
    <section>
      <h2 className="rail-title">
        <Glyph name="games-regular" size={22} /> Recently played
      </h2>
      <div className="game-rail stagger">
        {games.slice(0, 18).map((g, i) => (
          <button key={g.titleId} className={`game ${i === 0 ? 'jump' : ''}`} style={{ ['--i' as string]: Math.min(i, 10) }} onClick={(e) => (i === 0 ? void play(g) : openGame(s, { name: g.name, titleId: g.titleId, productId: g.productId, image: g.image }, e.currentTarget.querySelector<HTMLElement>('.art')))} title={i === 0 ? `Play ${g.name}` : `${g.name}: open game page`}>
            <div className="art" data-game-art={gameKey(g)}>
              {i === 0 && g.image && <img className="backdrop" src={artUrl(g.image, 336)} alt="" aria-hidden />}
              {g.image ? <img className="cover" src={artUrl(g.image, 336)} alt="" loading="lazy" /> : <span className="letter">{g.name.slice(0, 1)}</span>}
              {i === 0 && (
                <span className="jump-label">
                  <small>Jump back in</small>
                  <b>
                    <Icon name="play" size={14} /> Play
                  </b>
                </span>
              )}
            </div>
            <span className={`game-progress ${g.progress === undefined ? 'none' : ''}`} title={g.progress === undefined ? undefined : `${g.progress}% of achievements`}>
              {g.progress !== undefined && <i style={{ width: `${g.progress}%` }} />}
            </span>
            <strong>{g.name}</strong>
            {g.lastPlayed && <span>{fmt.ago(g.lastPlayed)}{g.progress !== undefined ? ` · ${g.progress}%` : ''}</span>}
            <span className="sr-only">{i === 0 ? ', play now' : ', open game page'}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

/** Restart or turn off the console, each confirmed (anyone playing on it is interrupted). */
function ConsoleMenu({ c }: { c: ConsoleInfo }) {
  const s = useStore()
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState<'TurnOff' | 'Reboot' | null>(null)
  const wrap = useRef<HTMLDivElement>(null)
  // Closes on a click anywhere else or Esc, like any menu.
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  if (c.powerState !== 'On') return null
  const power = async (cmd: 'TurnOff' | 'Reboot') => {
    setConfirm(null)
    const r = await nx().consoles.power(c.serverId, cmd)
    s.toast(r.ok ? { title: cmd === 'TurnOff' ? `Turning off ${c.name}` : `Restarting ${c.name}`, tone: 'ok' } : { title: 'That didn’t work', body: r.error.message, tone: 'danger' })
    if (r.ok) setTimeout(() => void s.refreshConsoles(true), 5000)
  }
  return (
    <div className="menu-wrap" ref={wrap}>
      <button className="btn secondary xl icon-xl" aria-label="More for this console" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="more" size={20} />
      </button>
      {open && (
        <div className="console-menu" role="menu">
          <button role="menuitem" onClick={() => (setOpen(false), setConfirm('Reboot'))}>
            <Icon name="refresh" size={16} /> Restart
          </button>
          <button role="menuitem" onClick={() => (setOpen(false), setConfirm('TurnOff'))}>
            <Icon name="power" size={16} /> Turn off
          </button>
        </div>
      )}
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
          <p>Anyone playing on it will be interrupted and unsaved progress may be lost.</p>
        </Modal>
      )}
    </div>
  )
}

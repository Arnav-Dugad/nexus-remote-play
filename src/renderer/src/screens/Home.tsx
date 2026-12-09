import { useEffect, useMemo, useState } from 'react'
import type { AchievementInfo, ConsoleInfo, FriendInfo, TitleInfo } from '../../../shared/types'
import { ConsoleVisual, consoleKind, useBrandAsset, type BrandSlot } from '../components/Artwork'
import { Icon, type IconName } from '../components/Icon'
import { SignInPanel } from '../components/SignIn'
import { GameAmbience } from '../components/GameAmbience'
import { fmt } from '../components/ui'
import { nx } from '../lib/bridge'
import { playGame } from '../lib/play'
import { gameKey, openGame } from '../lib/gameNav'
import { adviseSession } from '../lib/advisor'
import { allProfiles } from '../../../shared/profiles'
import { focusFriend, showMessages } from '../lib/friends'
import { renderSessionCard, saveCard } from '../lib/shareCard'
import { recordPlaytime } from '../lib/playLog'
import { nextTip } from '../lib/tips'
import { clearBaselines, newUnlocks, sessionBaselines } from '../lib/sessionUnlocks'
import { runningOn, streamingIssues, useFriends, useInbox, useNowPlaying, useRecentTitles, useXboxStatus, XBOX_STATUS_PAGE } from '../lib/xbl'
import { artUrl, weekSummary } from '../lib/text'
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
  const week = useMemo(() => weekSummary(history), [history])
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
    <div className={`page home ${lead?.image && settings.display.gameTheme ? 'themed' : ''}`}>
      {account.signedIn && <GameAmbience game={lead} enabled={settings.display.gameTheme} />}
      {account.signedIn && <XboxStatusBanner />}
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
              <button className="btn secondary xl" onClick={() => s.navigate('consoles')}>
                Help
              </button>
            </div>
          </div>
        </section>
      )}

      {s.lastSession && <SummarySheet />}

      {account.signedIn && <RecentGames primary={primary} onLoaded={(g) => setLead(g[0] ?? null)} />}
      {account.signedIn && <FriendsRail />}
      {account.signedIn && settings.tips.show && <TipCard />}

      <section>
        <h2 className="rail-title">
          {greeting()}
          {account.gamertag ? `, ${account.gamertag}` : ''}
          {week && <span className="rail-count">{week}</span>}
        </h2>
        <div className="tiles stagger">
          <Tile i={0} slot="tile-controls" icon="keyboard" title="Keyboard & mouse" sub="Play without a controller" to="controls" />
          <Tile i={1} slot="tile-quality" icon="sparkle" title="Picture" sub="Sharpening and upscaling" to="studio" />
          <Tile i={2} slot="tile-network" icon="pulse" title="Network" sub={probe?.tcpRttMedianMs ? `${Math.round(probe.tcpRttMedianMs)} ms to Xbox servers` : 'Check your connection'} to="network" />
          <Tile i={3} slot="tile-consoles" icon="console" title="Consoles" sub={consoles.length ? `${consoles.length} on this account` : 'Wake, restart, manage'} to="consoles" />
        </div>
      </section>

      {consoles.length > 1 && (
        <section>
          <h2 className="rail-title">Your consoles</h2>
          <div className="tiles stagger">
            {orderedConsoles(consoles, settings).map((c, i) => (
              <button key={c.serverId} style={{ ['--i' as string]: i }} className="console-tile" onClick={() => (c.remotePlayEnabled && c.powerState !== 'Off' ? s.startStream(c) : s.navigate('consoles'))}>
                <div className="art">
                  <ConsoleVisual consoleType={c.consoleType} on={c.powerState === 'On'} size={170} glow={false} />
                </div>
                <div className="info">
                  <strong>{c.name}</strong>
                  <span className="faint" style={{ fontSize: 13 }}>
                    {(() => {
                      const run = runningOn(c, nowPlaying, consoles)
                      return run ? `Playing ${run.name}` : `${powerLabel(c.powerState).label} · ${consoleTypeLabel(c.consoleType)}`
                    })()}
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

function Tile({ slot, icon, title, sub, to, i = 0 }: { slot: BrandSlot; icon: IconName; title: string; sub: string; to: Route; i?: number }) {
  const { navigate } = useStore()
  const img = useBrandAsset(slot)
  return (
    <button className="tile" style={{ ['--i' as string]: i }} onClick={() => navigate(to)}>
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
  const meta = [consoleTypeLabel(c.consoleType), s.profile.name, c.storage?.free !== undefined ? `${fmt.bytes(c.storage.free)} free` : null].filter(Boolean).join('  ·  ')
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

/** Shown after a session ends: how it went, at a glance. */
function SummarySheet() {
  const s = useStore()
  const r = s.lastSession!
  const sum = r.summary
  const received = (sum.resolutionsSeen?.[0]?.resolution ?? sum.resolution).replace('x', '×')
  const score = sum.stabilityScore ?? null
  const verdict = score === null ? 'Session ended' : score >= 85 ? 'Smooth session' : score >= 60 ? 'Mostly smooth' : 'Rough connection'
  const c = s.consoles.find((x) => x.serverId === r.consoleId)
  const advice = adviseSession(r, {
    connection: s.probe?.connectionType ?? 'unknown',
    band: s.probe?.wifi?.band,
    profiles: allProfiles(s.settings.customProfiles).map((p) => ({ id: p.id, name: p.name, resolution: p.settings.resolution }))
  })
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
                  <span className="icon">{a.icon ? <img src={artUrl(a.icon, 64)} alt="" /> : <Icon name="trophy" size={14} />}</span>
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
          <button className="btn secondary" onClick={() => s.navigate('network')}>
            Details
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
            {a.action && (
              <button
                className="btn sm secondary"
                onClick={() =>
                  void s.saveSettings((x) => ({ ...x, activeProfileId: a.action!.profileId })).then(() => s.toast({ title: `${a.action!.label.replace(/^Use /, '')} profile on`, body: 'It applies from your next stream.', tone: 'ok' }))
                }
              >
                {a.action.label}
              </button>
            )}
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
          Friends <span className="rail-count">{online ? `${online} online` : 'nobody online'}</span>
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
        <h2 className="rail-title">Recently played</h2>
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
      <h2 className="rail-title">Recently played</h2>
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

/** Shown only while Xbox Live reports problems that can stop Remote Play. */
function XboxStatusBanner() {
  const issues = streamingIssues(useXboxStatus().data)
  if (!issues.length) return null
  return (
    <div className="xbox-status-banner" role="status">
      <Icon name="alert" size={18} />
      <span>
        <strong>Xbox Live is having problems</strong> with {issues.map((i) => (i.scenarios.length ? `${i.service} (${i.scenarios.join(', ')})` : i.service)).join('; ')}. Streaming may not work until Microsoft fixes it.
      </span>
      <button className="btn sm secondary" onClick={() => void nx().app.openExternal(XBOX_STATUS_PAGE)}>
        Xbox status
      </button>
    </div>
  )
}

/** One tip at a time about features behind shortcuts or settings; "Next" dismisses it for good. */
function TipCard() {
  const s = useStore()
  const tip = nextTip(s.settings.tips.dismissed)
  if (!tip) return null
  // Dismisses the tip that is current when the change is saved, so quick repeated clicks move on
  // one tip each instead of dismissing the same one twice.
  const dismiss = () =>
    void s.saveSettings((x) => {
      const cur = nextTip(x.tips.dismissed)
      return cur ? { ...x, tips: { ...x.tips, dismissed: [...x.tips.dismissed, cur.id] } } : x
    })
  return (
    <aside className="tip-card" aria-label="Tip">
      <span className="tip-icon" aria-hidden>
        <Icon name="sparkle" size={16} />
      </span>
      <span className="tip-text">{tip.text}</span>
      {tip.action && (
        <button className="btn sm secondary" onClick={() => (dismiss(), s.navigate(tip.action!.route, tip.action!.section ? { section: tip.action!.section } : undefined))}>
          {tip.action.label}
        </button>
      )}
      <button className="btn sm ghost" onClick={dismiss}>
        Next tip
      </button>
      <button className="btn icon sm ghost" aria-label="Turn off tips" title="Turn off tips" onClick={() => void s.saveSettings((x) => ({ ...x, tips: { ...x.tips, show: false } }))}>
        <Icon name="close" size={14} />
      </button>
    </aside>
  )
}

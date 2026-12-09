import { useEffect, useMemo, useState } from 'react'
import type { AchievementInfo, AchievementSummary, TitleInfo } from '../../../shared/types'
import { AchievementArt } from '../components/AchievementArt'
import { Glyph } from '../components/Glyph'
import { Icon } from '../components/Icon'
import { cachedAchievements, loadAchievements, useProfile, useRecentTitles } from '../lib/xbl'
import { nx } from '../lib/bridge'
import { playGame } from '../lib/play'
import { formatDuration, nextMilestone, playStats } from '../lib/stats'
import { primaryConsole, useStore } from '../lib/store'
import { artUrl } from '../lib/text'
import { renderStatsCard, saveCard } from '../lib/shareCard'
import { playedSince, recordPlaytime } from '../lib/playLog'
import { easyWins, formatRarity, recentUnlocks, unlockedAcross, type GameUnlock } from '../lib/achievements'
import { openGame } from '../lib/gameNav'

/** Circular completion ring in the game's theme colour. */
function Ring({ value, size = 46 }: { value: number; size?: number }) {
  const r = (size - 6) / 2
  const c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="ring" role="img" aria-label={`${value}% complete`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="4" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--game-accent, var(--accent-text))"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={`${(value / 100) * c} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize={size * 0.26} fontWeight="700" fill="#fff">
        {value}
      </text>
    </svg>
  )
}

/** Minutes played per day for the last two weeks: one series, so no legend; the busiest day is labelled. */
function DailyChart({ days }: { days: { date: string; label: string; ms: number }[] }) {
  const W = 700
  const H = 150
  const pad = { l: 4, r: 4, t: 22, b: 26 }
  const max = Math.max(...days.map((d) => d.ms), 1)
  const bw = (W - pad.l - pad.r) / days.length
  const peak = days.reduce((a, d, i) => (d.ms > days[a].ms ? i : a), 0)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="daily-chart" role="img" aria-label="Time played per day, last 14 days">
      <line x1={pad.l} x2={W - pad.r} y1={H - pad.b + 0.5} y2={H - pad.b + 0.5} stroke="rgba(255,255,255,0.12)" />
      {days.map((d, i) => {
        const h = d.ms ? Math.max(3, ((H - pad.t - pad.b) * d.ms) / max) : 0
        const x = pad.l + i * bw + 2
        const w = bw - 4
        const y = H - pad.b - h
        const r = Math.min(4, w / 2, h)
        return (
          <g key={d.date}>
            <title>{`${d.label}: ${formatDuration(d.ms)}`}</title>
            <rect x={x} y={pad.t} width={w} height={H - pad.t - pad.b} fill="transparent" />
            {h > 0 && <path d={`M${x},${H - pad.b} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${H - pad.b} Z`} fill="var(--game-accent, var(--accent-text))" opacity={i === peak ? 1 : 0.55} />}
            {i === peak && d.ms > 0 && (
              <text x={x + w / 2} y={y - 6} textAnchor="middle" fontSize="11" fill="rgba(255,255,255,0.85)">
                {formatDuration(d.ms)}
              </text>
            )}
            {(i % 2 === days.length % 2 || i === days.length - 1) && (
              <text x={x + w / 2} y={H - 8} textAnchor="middle" fontSize="10.5" fill="rgba(255,255,255,0.45)">
                {i === days.length - 1 ? 'Today' : d.label}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

export function ProfileScreen() {
  const s = useStore()
  const { account, history, navigate, settings, consoles } = s
  const profile = useProfile(account.signedIn).data ?? null
  const recent = useRecentTitles(account.signedIn)
  const games = recent.data ?? (recent.loading ? null : [])
  const [lists, setLists] = useState<{ name: string; titleId: string; list: AchievementInfo[] }[] | null>(null)
  const stats = useMemo(() => playStats(history), [history])
  const primary = primaryConsole(consoles, settings)

  // Unlocked achievements across the six most recent games that have any: rarest and newest.
  // Cached lists draw at once; fresh ones replace them.
  useEffect(() => {
    if (!recent.data) return
    const withAch = recent.data.filter((g) => g.achievements && g.achievements.earned > 0).slice(0, 6)
    const build = (got: (AchievementSummary | undefined)[]) => withAch.map((g, i) => ({ name: g.name, titleId: g.titleId, list: got[i]?.list ?? [] }))
    const cached = withAch.map((g) => cachedAchievements(g.titleId))
    if (cached.some(Boolean)) setLists(build(cached))
    let live = true
    void Promise.all(withAch.map((g) => loadAchievements(g.titleId).catch(() => undefined))).then((got) => live && setLists(build(got)))
    return () => {
      live = false
    }
  }, [recent.data])
  const unlocked = useMemo<GameUnlock[] | null>(() => (lists ? unlockedAcross(lists) : null), [lists])
  const easy = useMemo(() => (lists ? easyWins(lists) : []), [lists])
  const rare = useMemo(() => (unlocked ? unlocked.filter((a) => a.rarity !== undefined).sort((a, b) => (a.rarity ?? 100) - (b.rarity ?? 100)).slice(0, 8) : null), [unlocked])
  const timeline = useMemo(() => (unlocked ? recentUnlocks(unlocked) : null), [unlocked])

  // Only games Xbox Live reports achievements for; sorted by how complete they are.
  const tracked = (games ?? []).filter((g) => g.achievements && g.achievements.maxGamerscore > 0).sort((a, b) => (b.progress ?? 0) - (a.progress ?? 0))
  const earned = tracked.reduce((n, g) => n + (g.achievements?.earned ?? 0), 0)
  const closest = tracked.filter((g) => (g.progress ?? 0) > 0 && (g.progress ?? 0) < 100).slice(0, 6)
  const completed = tracked.filter((g) => g.progress === 100).length
  // Real playtime on the console, from Xbox Live statistics.
  const played = (games ?? []).filter((g) => (g.minutesPlayed ?? 0) > 0).sort((a, b) => (b.minutesPlayed ?? 0) - (a.minutesPlayed ?? 0))
  const playedTotal = played.reduce((n, g) => n + (g.minutesPlayed ?? 0), 0)
  // This week's real playtime, from the daily snapshots of Xbox's totals (see playLog).
  const week = useMemo(() => (recent.data ? playedSince(recordPlaytime(recent.data)) : null), [recent.data])

  // A 1200×630 picture of your stats, saved to Captures and copied, ready to paste anywhere.
  const [sharing, setSharing] = useState(false)
  const shareCard = async () => {
    if (!profile) return
    setSharing(true)
    try {
      const css = getComputedStyle(document.documentElement)
      const b64 = await renderStatsCard({
        gamertag: profile.gamertag || account.gamertag || 'Player',
        gamerscore: profile.gamerscore,
        picture: profile.picture,
        accent: css.getPropertyValue('--accent').trim() || '#13873b',
        accentText: css.getPropertyValue('--accent-text').trim() || '#45d27a',
        achievements: earned,
        minutes: playedTotal,
        games: played.slice(0, 3).map((g) => ({ name: g.name, image: g.image, minutes: g.minutesPlayed ?? 0, progress: g.progress }))
      })
      const copied = await saveCard(b64, 'Stats card')
      s.toast({ title: 'Stats card ready', body: copied ? 'Saved to Captures and copied: paste it anywhere with Ctrl+V.' : 'Saved to Captures.', tone: 'ok' })
    } catch (e) {
      s.toast({ title: 'Could not make the card', body: (e as Error).message, tone: 'danger' })
    } finally {
      setSharing(false)
    }
  }
  const topGames = played.slice(0, 8)
  const topMax = Math.max(1, ...topGames.map((g) => g.minutesPlayed ?? 0))
  const achText = (g: TitleInfo) => `${g.achievements?.earned ?? 0}${g.achievements?.total ? ` / ${g.achievements.total}` : ''} achievements · ${g.achievements?.gamerscore ?? 0} / ${g.achievements?.maxGamerscore ?? 0} G`

  if (!account.signedIn)
    return (
      <div className="page">
        <div className="empty" style={{ padding: '80px 0' }}>
          <Icon name="user" size={34} />
          <h2>Sign in to see your profile</h2>
          <button className="btn primary" onClick={() => navigate('settings', { section: 'account' })}>
            Sign in
          </button>
        </div>
      </div>
    )

  return (
    <div className="page profile">
      <section className="profile-hero">
        <div className="pic">{profile?.picture ? <img src={artUrl(profile.picture, 208)} alt="" /> : (profile?.gamertag ?? account.gamertag ?? '?').slice(0, 1).toUpperCase()}</div>
        <div>
          <h1>{profile?.gamertag || account.gamertag}</h1>
          <div className="gs">
            <Glyph name="trophy-color" size={30} />
            <strong>{profile ? profile.gamerscore.toLocaleString() : '—'}</strong>
            <span>Gamerscore</span>
          </div>
          {profile && profile.gamerscore > 0 && (() => {
            const m = nextMilestone(profile.gamerscore)
            const easyG = easy.reduce((n, a) => n + a.gamerscore, 0)
            return (
              <div className="gs-next">
                <span className="gs-bar" role="progressbar" aria-label={`Progress to ${m.target.toLocaleString()} Gamerscore`} aria-valuenow={m.pct} aria-valuemin={0} aria-valuemax={100}>
                  <i style={{ width: `${m.pct}%` }} />
                </span>
                <span>
                  <b>{m.remaining.toLocaleString()} G</b> to {m.target.toLocaleString()}
                  {easyG > 0 && <span className="muted"> · your easy wins below are worth {easyG} G</span>}
                </span>
              </div>
            )
          })()}
          {games && (
            <p className="muted">
              {games.length} recent games · {earned.toLocaleString()} achievements unlocked · {completed} completed
            </p>
          )}
        </div>
        <div className="row" style={{ marginLeft: 'auto', alignSelf: 'flex-start', gap: 8 }}>
          <button className="btn primary" disabled={!profile || !games || sharing} onClick={() => void shareCard()}>
            <Icon name="camera" size={16} /> {sharing ? 'Making card…' : 'Share card'}
          </button>
          <button className="btn secondary" onClick={() => navigate('captures')}>
            <Icon name="camera" size={16} /> Captures
          </button>
        </div>
      </section>

      {closest.length > 0 && (
        <section>
          <h2 className="rail-title">
            <Glyph name="trophy-color" size={24} /> Closest to 100%
          </h2>
          <div className="closest stagger">
            {closest.map((g, i) => (
              <button key={g.titleId} className="closest-card" style={{ ['--i' as string]: i }} onClick={() => void playGame(s, primary, g)} title={`Play ${g.name}`}>
                {g.image ? <img src={artUrl(g.image, 160)} alt="" /> : <span className="letter">{g.name.slice(0, 1)}</span>}
                <span className="txt">
                  <strong>{g.name}</strong>
                  <span>{achText(g)}</span>
                </span>
                <Ring value={g.progress ?? 0} />
              </button>
            ))}
          </div>
        </section>
      )}

      {easy.length > 0 && (
        <section>
          <h2 className="rail-title">
            <Glyph name="reward-color" size={24} /> Easy wins <span className="rail-count">locked achievements most players already have</span>
          </h2>
          <div className="rare-grid stagger">
            {easy.map((a, i) => {
              const g = recent.data?.find((t) => t.titleId === a.titleId)
              return (
                <button
                  key={`${a.titleId}-${a.id}`}
                  className="rare-card easy-card"
                  style={{ ['--i' as string]: i }}
                  onClick={() => openGame(s, { name: a.game, titleId: a.titleId, productId: g?.productId, image: g?.image })}
                  title={`${a.description} (${a.game})`}
                >
                  <span className="icon"><AchievementArt a={a} size={20} /></span>
                  <span className="txt">
                    <strong>{a.name}</strong>
                    <span>
                      {a.game}
                      {a.gamerscore ? ` · ${a.gamerscore} G` : ''}
                    </span>
                  </span>
                  <span className="rarity" title={`${formatRarity(a.rarity ?? 0)} of players have this`}>
                    {formatRarity(a.rarity ?? 0)}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {timeline && timeline.days.length > 0 && (
        <section>
          <h2 className="rail-title">
            <Glyph name="ribbon-color" size={24} /> Recent unlocks{' '}
            <span className="rail-count">
              {timeline.month.count
                ? `${timeline.month.count} this month · ${timeline.month.gamerscore.toLocaleString()} G`
                : 'none yet this month'}
            </span>
          </h2>
          <div className="unlock-feed">
            {timeline.days.map((d) => (
              <div key={d.label} className="unlock-day">
                <h3>{d.label}</h3>
                <ul>
                  {d.items.map((a) => (
                    <li key={`${a.titleId}-${a.id}`}>
                      <span className="icon"><AchievementArt a={a} /></span>
                      <span className="txt">
                        <strong>{a.name}</strong>
                        <span>
                          {a.game} · {new Date(a.unlockedAt!).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                        </span>
                      </span>
                      {a.gamerscore > 0 && <b>{a.gamerscore} G</b>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="rail-title">
          <Glyph name="ribbon-star-color" size={24} /> Rarest achievements
        </h2>
        {rare === null ? (
          <div className="rare-grid">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton" style={{ height: 76 }} />
            ))}
          </div>
        ) : rare.length === 0 ? (
          <p className="muted">Unlock achievements in your recent games and the rarest ones show up here.</p>
        ) : (
          <div className="rare-grid stagger">
            {rare.map((a, i) => (
              <div key={`${a.game}-${a.id}`} className="rare-card" style={{ ['--i' as string]: i }}>
                <span className="icon"><AchievementArt a={a} size={20} /></span>
                <span className="txt">
                  <strong>{a.name}</strong>
                  <span>{a.game}</span>
                </span>
                <span className="rarity" title={`${formatRarity(a.rarity ?? 0)} of players have this`}>
                  {formatRarity(a.rarity ?? 0)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {played.length > 0 && (
        <section>
          <h2 className="rail-title">
            <Glyph name="games-regular" size={22} /> Play time on Xbox <span className="rail-count">{formatDuration(playedTotal * 60_000)} across your recent games</span>
          </h2>
          {week && week.total > 0 && (
            <p className="week-on-xbox">
              <b>{formatDuration(week.total * 60_000)}</b> on Xbox since {new Date(`${week.since}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long' })}
              <span className="muted"> · {week.games.slice(0, 3).map((g) => `${g.name} ${formatDuration(g.minutes * 60_000)}`).join(' · ')}</span>
            </p>
          )}
          <div className="card most-played">
            {topGames.map((g) => (
              <div key={g.titleId} className="mp-row" title={`${g.name}: ${formatDuration((g.minutesPlayed ?? 0) * 60_000)} on Xbox`}>
                <span className="name">{g.name}</span>
                <span className="bar">
                  <i style={{ width: `${((g.minutesPlayed ?? 0) / topMax) * 100}%` }} />
                </span>
                <span className="val">{formatDuration((g.minutesPlayed ?? 0) * 60_000)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="rail-title">
          <Glyph name="xbox-controller-regular" size={22} /> Streaming with this app <span className="rail-count">your last {stats.sessions} sessions</span>
        </h2>
        <div className="kpis">
          <div>
            <strong>{formatDuration(stats.totalMs)}</strong>
            <span>streamed</span>
          </div>
          <div>
            <strong>{formatDuration(stats.weekMs)}</strong>
            <span>streamed this week</span>
          </div>
          <div>
            <strong>{stats.hdShare === null ? '—' : `${Math.round(stats.hdShare * 100)}%`}</strong>
            <span>of time in 1080p</span>
          </div>
          <div>
            <strong>{stats.medianRttMs === null ? '—' : `${Math.round(stats.medianRttMs)} ms`}</strong>
            <span>typical round trip</span>
          </div>
          <div>
            <strong>{stats.avgStability ?? '—'}</strong>
            <span>average stability</span>
          </div>
        </div>
        <div className="stats-grid">
          <div className="card">
            <h3>Last 14 days</h3>
            <DailyChart days={stats.days} />
          </div>
          <div className="card">
            <h3>Most streamed</h3>
            {stats.perGame.length === 0 ? (
              <p className="muted">Games you stream with this app show up here.</p>
            ) : (
              <div className="most-played">
                {stats.perGame.slice(0, 6).map((g) => (
                  <div key={g.name} className="mp-row" title={`${g.name}: ${formatDuration(g.ms)} streamed`}>
                    <span className="name">{g.name}</span>
                    <span className="bar">
                      <i style={{ width: `${(g.ms / Math.max(1, stats.perGame[0].ms)) * 100}%` }} />
                    </span>
                    <span className="val">{formatDuration(g.ms)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {tracked.length > 0 && (
        <section>
          <h2 className="rail-title">
            <Glyph name="medal-regular" size={22} /> Completion <span className="rail-count">{tracked.length} games, most complete first</span>
          </h2>
          <div className="completion-grid">
            {tracked.map((g) => (
              <div key={g.titleId} className="completion-row">
                {g.image ? <img src={artUrl(g.image, 96)} alt="" /> : <span className="letter">{g.name.slice(0, 1)}</span>}
                <span className="txt">
                  <strong>{g.name}</strong>
                  <span>{achText(g)}</span>
                </span>
                <Ring value={g.progress ?? 0} size={40} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

import { useEffect, useMemo, useState } from 'react'
import type { AchievementSummary, FriendInfo, GameDetails, TitleInfo } from '../../../shared/types'
import { Icon } from '../components/Icon'
import { nx } from '../lib/bridge'
import { playGame } from '../lib/play'
import { formatDuration, playStats } from '../lib/stats'
import { primaryConsole, useStore } from '../lib/store'
import { artUrl } from '../lib/text'
import { withViewTransition } from '../lib/transition'

/** A game's own page: Store art and story, your progress, friends playing it, and Play. */
export function GameScreen() {
  const s = useStore()
  const g = s.game
  const [details, setDetails] = useState<GameDetails | null>(null)
  const [title, setTitle] = useState<TitleInfo | null>(null)
  const [ach, setAch] = useState<AchievementSummary | null>(null)
  const [friends, setFriends] = useState<FriendInfo[]>([])
  const [slide, setSlide] = useState(0)
  const [shot, setShot] = useState<number | null>(null)
  const [more, setMore] = useState(false)
  const [accent, setAccent] = useState<string | null>(null)
  const primary = primaryConsole(s.consoles, s.settings)

  useEffect(() => {
    if (!g) return
    let live = true
    setDetails(null)
    setAch(null)
    setSlide(0)
    // Recently played gives the title ID, Store ID and progress; the Store gives art and story.
    void nx()
      .titles.recent()
      .then((r) => {
        if (!live || !r.ok) return
        const t = r.value.find((x) => (g.titleId && x.titleId === g.titleId) || (g.productId && x.productId === g.productId)) ?? null
        setTitle(t)
        const pid = g.productId ?? t?.productId
        if (pid) void nx().store.products([pid]).then((d) => live && d.ok && setDetails(d.value[pid] ?? null))
        const tid = g.titleId ?? t?.titleId
        if (tid && (t?.achievements?.maxGamerscore ?? 1) > 0) void nx().titles.achievements(tid).then((a) => live && a.ok && setAch(a.value))
      })
    void nx()
      .friends.list()
      .then((r) => live && r.ok && setFriends(r.value.filter((f) => f.playing && f.playing.toLowerCase() === g.name.toLowerCase())))
    return () => {
      live = false
    }
  }, [g])

  // Hero slideshow: the key art, then each screenshot, cross-fading every seven seconds.
  const slides = useMemo(() => [details?.hero, ...(details?.screenshots ?? [])].filter((x): x is string => !!x).slice(0, 8), [details])
  useEffect(() => {
    if (slides.length < 2 || document.documentElement.dataset.reducedMotion === 'true') return
    const t = setInterval(() => setSlide((i) => (i + 1) % slides.length), 7000)
    return () => clearInterval(t)
  }, [slides.length])

  // The page takes its own colour from the game's box art.
  const boxForColor = details?.boxArt ?? title?.image ?? g?.image
  useEffect(() => {
    setAccent(null)
    if (!boxForColor) return
    let live = true
    void nx()
      .titles.color(boxForColor)
      .then((c) => live && setAccent(c))
    return () => {
      live = false
    }
  }, [boxForColor])
  const accentStyle = useMemo(() => {
    if (!accent) return undefined
    const n = parseInt(accent.slice(1), 16)
    return { ['--game-accent' as string]: accent, ['--game-accent-rgb' as string]: `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}` }
  }, [accent])

  const mine = useMemo(() => (g ? playStats(s.history.filter((h) => h.summary.title?.toLowerCase() === g.name.toLowerCase())) : null), [g, s.history])

  if (!g) return null
  const name = details?.title ?? g.name
  const box = details?.boxArt ?? title?.image ?? g.image
  // The full list (when Xbox Live has one for this game) gives exact counts; Xbox 360 games use the summary.
  const counts = ach && ach.total > 0 ? { earned: ach.earned, total: ach.total, gamerscore: ach.gamerscore, maxGamerscore: ach.maxGamerscore } : title?.achievements
  const progress = counts && counts.maxGamerscore > 0 ? Math.round((counts.gamerscore / counts.maxGamerscore) * 100) : title?.progress
  const nextUp = ach?.list.filter((a) => !a.unlocked).slice(0, 5) ?? []
  const year = details?.released ? new Date(details.released).getFullYear() : null
  const back = () =>
    withViewTransition(
      () => s.navigate(g.from && g.from !== 'game' ? g.from : 'home'),
      document.querySelector<HTMLElement>('.game-hero-box'),
      'game-art',
      () => document.querySelector<HTMLElement>(`[data-game-art="${CSS.escape(g.titleId ?? g.productId ?? g.name)}"]`)
    )

  return (
    <div className="page game-page" style={accentStyle}>
      <section className="game-hero">
        <div className="game-hero-media" aria-hidden>
          {slides.length ? (
            slides.map((src, i) => <img key={src} src={artUrl(src, 1920)} alt="" className={i === slide ? 'on' : ''} />)
          ) : box ? (
            <img src={artUrl(box, 480)} alt="" className="on blur" />
          ) : null}
        </div>
        <div className="game-hero-scrim" />
        <div className="game-hero-content">
          <button className="btn ghost sm game-back" onClick={back}>
            <Icon name="chevronRight" size={14} style={{ transform: 'rotate(180deg)' }} /> Back
          </button>
          <div className="game-hero-row">
            <div className="game-hero-box" style={{ viewTransitionName: 'game-art' }}>
              {box ? <img src={artUrl(box, 400)} alt="" /> : <span>{name.slice(0, 1)}</span>}
            </div>
            <div className="game-hero-text">
              <div className="game-meta">{[details?.genre, details?.developer, year].filter(Boolean).join(' · ')}</div>
              <h1>{name}</h1>
              {details?.shortDescription && <p className="game-tagline">{details.shortDescription}</p>}
              <div className="row" style={{ marginTop: 18, gap: 10 }}>
                <button className="btn primary xl" onClick={() => void playGame(s, primary, { titleId: title?.titleId ?? g.titleId ?? '', name: g.name, image: box, productId: details?.productId ?? title?.productId ?? g.productId, devices: [] })}>
                  <Icon name="play" size={18} /> Play
                </button>
                {progress !== undefined && (
                  <span className="game-progress-chip">
                    <b>{progress}%</b> of achievements
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
        {slides.length > 1 && (
          <div className="game-dots" role="tablist" aria-label="Pictures">
            {slides.map((src, i) => (
              <button key={src} role="tab" aria-selected={i === slide} aria-label={`Picture ${i + 1}`} className={i === slide ? 'on' : ''} onClick={() => setSlide(i)} />
            ))}
          </div>
        )}
      </section>

      <div className="game-body">
        <div className="game-main">
          {details?.description && (
            <section>
              <h2 className="rail-title">About</h2>
              <div className={`game-about ${more ? 'open' : ''}`}>
                {details.description.split(/\n{2,}/).map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
              {details.description.length > 420 && (
                <button className="btn ghost sm" onClick={() => setMore((v) => !v)}>
                  {more ? 'Show less' : 'Read more'}
                </button>
              )}
              <div className="game-facts">
                {details.developer && (
                  <span>
                    <small>Developer</small>
                    {details.developer}
                  </span>
                )}
                {details.publisher && (
                  <span>
                    <small>Publisher</small>
                    {details.publisher}
                  </span>
                )}
                {details.released && (
                  <span>
                    <small>Released</small>
                    {new Date(details.released).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}
                  </span>
                )}
                {details.genre && (
                  <span>
                    <small>Genre</small>
                    {details.genre}
                  </span>
                )}
              </div>
            </section>
          )}
          {details && details.screenshots.length > 0 && (
            <section>
              <h2 className="rail-title">Screenshots</h2>
              <div className="game-shots">
                {details.screenshots.map((src, i) => (
                  <button key={src} className="game-shot" onClick={() => setShot(i)} aria-label={`Screenshot ${i + 1}`}>
                    <img src={artUrl(src, 640)} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            </section>
          )}
          {!details && !g.productId && !title?.productId && <p className="muted">This game has no Store listing to show.</p>}
        </div>

        <aside className="game-side">
          {counts && (
            <section className="side-card">
              <h3>Your progress</h3>
              <div className="row" style={{ gap: 16 }}>
                <div className="big-ring" style={{ ['--p' as string]: `${progress ?? 0}` }}>
                  <span>{progress ?? 0}%</span>
                </div>
                <div className="col" style={{ gap: 4 }}>
                  <strong>
                    {counts.earned}
                    {counts.total ? ` / ${counts.total}` : ''} achievements
                  </strong>
                  <span className="muted">
                    {counts.gamerscore} / {counts.maxGamerscore} Gamerscore
                  </span>
                </div>
              </div>
              {nextUp.length > 0 && (
                <>
                  <h4>Up next</h4>
                  <ul className="up-next">
                    {nextUp.map((a) => (
                      <li key={a.id}>
                        <span className="icon">{a.icon ? <img src={artUrl(a.icon, 80)} alt="" /> : <Icon name="trophy" size={14} />}</span>
                        <span className="txt">
                          <strong>{a.name}</strong>
                          <span>{a.description}</span>
                        </span>
                        {a.gamerscore > 0 && <b>{a.gamerscore} G</b>}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}
          {friends.length > 0 && (
            <section className="side-card">
              <h3>Playing now</h3>
              {friends.map((f) => (
                <div key={f.xuid} className="row" style={{ gap: 10 }}>
                  <span className="mini-pic">{f.picture ? <img src={artUrl(f.picture, 64)} alt="" /> : f.gamertag.slice(0, 1)}</span>
                  <strong>{f.gamertag}</strong>
                </div>
              ))}
            </section>
          )}
          {((mine && mine.sessions > 0) || (title?.minutesPlayed ?? 0) > 0) && (
            <section className="side-card">
              <h3>Your time</h3>
              {(title?.minutesPlayed ?? 0) > 0 && (
                <div className="row between">
                  <span className="muted">Played on Xbox</span>
                  <strong>{formatDuration((title?.minutesPlayed ?? 0) * 60_000)}</strong>
                </div>
              )}
              {mine && mine.sessions > 0 && (
                <div className="row between">
                  <span className="muted">Streamed with this app</span>
                  <strong>
                    {formatDuration(mine.totalMs)} · {mine.sessions} session{mine.sessions === 1 ? '' : 's'}
                  </strong>
                </div>
              )}
              {mine && mine.hdShare !== null && (
                <div className="row between">
                  <span className="muted">In 1080p</span>
                  <strong>{Math.round(mine.hdShare * 100)}%</strong>
                </div>
              )}
            </section>
          )}
        </aside>
      </div>

      {shot !== null && details && (
        <div className="lightbox" role="dialog" aria-label="Screenshot" onMouseDown={(e) => e.target === e.currentTarget && setShot(null)}>
          <div className="lightbox-media">
            <img src={artUrl(details.screenshots[shot], 1920)} alt="" />
          </div>
          <div className="lightbox-bar">
            <span>
              <strong>{name}</strong>
              <span className="muted">
                {' '}
                · Screenshot {shot + 1} of {details.screenshots.length}
              </span>
            </span>
            <div className="row">
              <button className="btn secondary sm" onClick={() => setShot((i) => ((i ?? 0) + details.screenshots.length - 1) % details.screenshots.length)}>
                Previous
              </button>
              <button className="btn secondary sm" onClick={() => setShot((i) => ((i ?? 0) + 1) % details.screenshots.length)}>
                Next
              </button>
              <button className="btn icon sm ghost" aria-label="Close" onClick={() => setShot(null)}>
                <Icon name="close" size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

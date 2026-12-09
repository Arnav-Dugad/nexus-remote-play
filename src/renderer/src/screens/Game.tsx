import { useEffect, useMemo, useState } from 'react'
import type { AchievementInfo, GameDetails, GameFeature, TitleInfo } from '../../../shared/types'
import { AchievementArt } from '../components/AchievementArt'
import { Glyph } from '../components/Glyph'
import { Icon } from '../components/Icon'
import { nx } from '../lib/bridge'
import { playGame } from '../lib/play'
import { formatDuration, playStats } from '../lib/stats'
import { primaryConsole, useStore } from '../lib/store'
import { artUrl } from '../lib/text'
import { withViewTransition } from '../lib/transition'
import { useSwr } from '../lib/swr'
import { cachedFriendGames, loadFriendGames, useAchievements, useFriends, useRecentTitles } from '../lib/xbl'
import { friendsWhoPlayed } from '../lib/friends'
import { fmt } from '../components/ui'
import { accentPalette } from '../lib/accent'
import { achievementView, formatRarity, guideLinks, rarityTier, type AchievementFilter } from '../lib/achievements'

/** A game's own page: Store art and story, your progress, friends playing it, and Play. */
export function GameScreen() {
  const s = useStore()
  const g = s.game
  const [slide, setSlide] = useState(0)
  const [shot, setShot] = useState<number | null>(null)
  const [more, setMore] = useState(false)
  const [accent, setAccent] = useState<string | null>(null)
  const [achFilter, setAchFilter] = useState<AchievementFilter>('easiest')
  const [achQuery, setAchQuery] = useState('')
  const [achAll, setAchAll] = useState(false)
  const primary = primaryConsole(s.consoles, s.settings)

  // Everything comes from the instant cache first and refreshes in the background.
  // Recently played gives the title ID, Store ID and progress; the Store gives art and story.
  const recent = useRecentTitles(!!g)
  const title = useMemo(() => (g && recent.data?.find((x) => (g.titleId && x.titleId === g.titleId) || (g.productId && x.productId === g.productId))) || null, [g, recent.data])
  const pid = g?.productId ?? title?.productId
  const store = useSwr<Record<string, GameDetails>>(pid ? `store.${pid}` : null, () => nx().store.products([pid!]))
  const details = (pid && store.data?.[pid]) || null
  const tid = g?.titleId ?? title?.titleId
  const ach = useAchievements(tid && (title?.achievements?.maxGamerscore ?? 1) > 0 ? tid : null).data ?? null
  const features = useSwr<GameFeature[]>(tid ? `features.${tid}` : null, () => nx().titles.features(tid!)).data ?? []
  const allFriends = useFriends(!!g).data
  const friends = useMemo(() => (g && allFriends ? allFriends.filter((f) => f.playing && f.playing.toLowerCase() === g.name.toLowerCase()) : []), [g, allFriends])
  // Friends who have played this game (their recently played lists, cached and shared with Friends).
  const [friendGames, setFriendGames] = useState<Map<string, TitleInfo[]>>(new Map())
  useEffect(() => {
    if (!allFriends?.length) return
    let live = true
    const list = allFriends.slice(0, 16)
    setFriendGames(new Map(list.map((f) => [f.xuid, cachedFriendGames(f.xuid) ?? []])))
    void (async () => {
      for (let i = 0; i < list.length && live; i += 4) {
        const got = await Promise.all(list.slice(i, i + 4).map((f) => loadFriendGames(f.xuid).catch(() => undefined)))
        if (!live) return
        setFriendGames((m) => {
          const next = new Map(m)
          list.slice(i, i + 4).forEach((f, j) => got[j] && next.set(f.xuid, got[j]!))
          return next
        })
      }
    })()
    return () => {
      live = false
    }
  }, [allFriends?.map((f) => f.xuid).join()])
  const played = useMemo(() => (g && allFriends ? friendsWhoPlayed(allFriends, friendGames, tid, g.name) : []), [g, allFriends, friendGames, tid])

  useEffect(() => {
    setSlide(0)
    setAchFilter('easiest')
    setAchQuery('')
    setAchAll(false)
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
    return { ['--game-accent' as string]: accent, ['--game-accent-rgb' as string]: `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`, ['--game-accent-text' as string]: accentPalette(accent)?.text ?? accent }
  }, [accent])

  const mine = useMemo(() => (g ? playStats(s.history.filter((h) => h.summary.title?.toLowerCase() === g.name.toLowerCase())) : null), [g, s.history])

  if (!g) return null
  const name = details?.title ?? g.name
  const box = details?.boxArt ?? title?.image ?? g.image
  // The full list (when Xbox Live has one for this game) gives exact counts; Xbox 360 games use the summary.
  const counts = ach && ach.total > 0 ? { earned: ach.earned, total: ach.total, gamerscore: ach.gamerscore, maxGamerscore: ach.maxGamerscore } : title?.achievements
  const progress = counts && counts.maxGamerscore > 0 ? Math.round((counts.gamerscore / counts.maxGamerscore) * 100) : title?.progress
  // The likeliest next unlocks: locked achievements most players already have.
  const nextUp = ach ? achievementView(ach.list, 'easiest').slice(0, 4) : []
  const achList = ach ? achievementView(ach.list, achFilter, achQuery) : []
  const hasRarity = !!ach?.list.some((a) => a.rarity !== undefined)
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
            // Only the current slide, the one fading out and the next one are in the page: eight
            // full-size pictures at once cost hundreds of MB of graphics memory.
            slides.map((src, i) => {
              const n = slides.length
              const near = i === slide || i === (slide + 1) % n || i === (slide + n - 1) % n
              return near ? <img key={src} src={artUrl(src, 1920)} alt="" className={i === slide ? 'on' : ''} decoding="async" /> : null
            })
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
          {features.length > 0 && (
            <section aria-label="Features on Xbox">
              <h2 className="rail-title">On Xbox</h2>
              <ul className="feature-chips">
                {features.map((f) => (
                  <li key={f.id} className={`feature-chip ${f.kind}`}>
                    {f.label}
                  </li>
                ))}
              </ul>
              {features.some((f) => f.id === '120fps') && <p className="muted feature-note">Remote Play streams at up to 60 fps; the console itself runs the game at its full frame rate.</p>}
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
          {ach && ach.list.length > 0 && (
            <section className="ach-hunter" aria-label="Achievements">
              <div className="row between" style={{ alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
                <h2 className="rail-title" style={{ margin: 0 }}>
                  <Glyph name="trophy-color" size={24} /> Achievements <span className="rail-count">{ach.earned} of {ach.list.length} unlocked</span>
                </h2>
                <div className="lib-search">
                  <Icon name="search" size={15} />
                  <input className="input" placeholder="Search achievements" value={achQuery} onChange={(e) => setAchQuery(e.target.value)} aria-label="Search achievements" />
                </div>
              </div>
              <div className="chip-row ach-filters" role="group" aria-label="Show">
                {(
                  [
                    ['easiest', hasRarity ? 'Easiest next' : 'Locked first'],
                    ['locked', 'Most Gamerscore'],
                    ['unlocked', 'Recently unlocked'],
                    ['rarest', 'Rarest unlocked']
                  ] as [AchievementFilter, string][]
                ).map(([k, label]) => (
                  <button key={k} aria-pressed={achFilter === k} className={`chip ${achFilter === k ? 'on' : ''}`} onClick={() => { setAchFilter(k); setAchAll(false) }}>
                    {label}
                  </button>
                ))}
              </div>
              {achList.length === 0 ? (
                <p className="muted ach-empty">{achQuery ? `No achievements match "${achQuery}".` : achFilter === 'unlocked' || achFilter === 'rarest' ? 'No achievements unlocked yet.' : 'Every achievement is unlocked. Nice work!'}</p>
              ) : (
                <ul className="hunt-list stagger">
                  {(achAll ? achList : achList.slice(0, 12)).map((a, i) => (
                    <AchievementRow key={a.id} a={a} i={i} game={name} />
                  ))}
                </ul>
              )}
              {!achAll && achList.length > 12 && (
                <button className="btn ghost sm" onClick={() => setAchAll(true)}>
                  Show all {achList.length}
                </button>
              )}
            </section>
          )}
          {!details && !g.productId && !title?.productId && <p className="muted">This game has no Store listing to show.</p>}
        </div>

        <aside className="game-side">
          {counts && (
            <section className="side-card">
              <h3 className="side-title">
                <Glyph name="trophy-filled" size={18} /> Your progress
              </h3>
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
                  <h4>{hasRarity ? 'Easiest next' : 'Up next'}</h4>
                  <ul className="up-next">
                    {nextUp.map((a) => (
                      <li key={a.id}>
                        <span className="icon"><AchievementArt a={a} size={14} px={80} /></span>
                        <span className="txt">
                          <strong>{a.name}</strong>
                          <span>{a.description}</span>
                        </span>
                        <span className="up-next-end">
                          {a.gamerscore > 0 && <b>{a.gamerscore} G</b>}
                          {a.rarity !== undefined && <small>{formatRarity(a.rarity)} have it</small>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}
          {friends.length > 0 && (
            <section className="side-card">
              <h3 className="side-title">
                <Glyph name="xbox-console-regular" size={18} /> Playing now
              </h3>
              {friends.map((f) => (
                <div key={f.xuid} className="row" style={{ gap: 10 }}>
                  <span className="mini-pic">{f.picture ? <img src={artUrl(f.picture, 64)} alt="" /> : f.gamertag.slice(0, 1)}</span>
                  <strong>{f.gamertag}</strong>
                </div>
              ))}
            </section>
          )}
          {played.length > 0 && (
            <section className="side-card">
              <h3 className="side-title">
                <Glyph name="people-game-controller-regular" size={18} /> Friends who play this
              </h3>
              <ul className="who-played">
                {played.slice(0, 6).map(({ friend: f, game: fg }) => (
                  <li key={f.xuid}>
                    <span className="mini-pic">{f.picture ? <img src={artUrl(f.picture, 64)} alt="" /> : f.gamertag.slice(0, 1)}</span>
                    <span className="txt">
                      <strong>{f.gamertag}</strong>
                      <span>{fg.lastPlayed ? `played ${fmt.ago(fg.lastPlayed)}` : 'played'}</span>
                    </span>
                    {fg.progress !== undefined && <b title={`${f.gamertag}: ${fg.progress}% of achievements`}>{fg.progress}%</b>}
                  </li>
                ))}
              </ul>
              {progress !== undefined && <span className="muted" style={{ fontSize: 12 }}>You: {progress}%</span>}
            </section>
          )}
          {((mine && mine.sessions > 0) || (title?.minutesPlayed ?? 0) > 0) && (
            <section className="side-card">
              <h3 className="side-title">
                <Glyph name="games-regular" size={18} /> Your time
              </h3>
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

function AchievementRow({ a, i, game }: { a: AchievementInfo; i: number; game: string }) {
  const tier = rarityTier(a.rarity)
  const [open, setOpen] = useState(false)
  const links = guideLinks(game, a.name)
  return (
    <li className={`ach-row ${a.unlocked ? 'unlocked' : 'locked'} ${open ? 'open' : ''}`} style={{ ['--i' as string]: Math.min(i, 10) }}>
      <button className="ach-main" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="ach-icon"><AchievementArt a={a} /></span>
        <span className="ach-txt">
          <strong>{a.name}</strong>
          <span>{a.description}</span>
        </span>
        <span className="ach-end">
          {a.gamerscore > 0 && <b>{a.gamerscore} G</b>}
          {a.rarity !== undefined && (
            <span className={`ach-rarity ${tier ?? ''}`} title={`${formatRarity(a.rarity)} of players have this`}>
              {tier === 'ultra' ? 'Ultra rare · ' : tier === 'rare' ? 'Rare · ' : ''}
              {formatRarity(a.rarity)}
            </span>
          )}
          {a.unlocked && a.unlockedAt ? <small>{new Date(a.unlockedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</small> : null}
        </span>
      </button>
      {open && (
        <div className="ach-guides">
          <span className="muted">{a.unlocked ? 'Unlocked' : 'How to get it'}:</span>
          <button className="btn sm secondary" onClick={() => void nx().app.openExternal(links.video)}>
            <Icon name="play" size={13} /> Watch a guide
          </button>
          <button className="btn sm ghost" onClick={() => void nx().app.openExternal(links.tips)}>
            <Icon name="external" size={13} /> Read tips
          </button>
        </div>
      )}
    </li>
  )
}

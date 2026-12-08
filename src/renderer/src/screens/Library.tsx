import { useEffect, useMemo, useState } from 'react'
import type { ConsoleInfo, GameDetails, InstalledApp } from '../../../shared/types'
import { Icon } from '../components/Icon'
import { nx } from '../lib/bridge'
import { gameKey, openGame } from '../lib/gameNav'
import { playGame } from '../lib/play'
import { orderedConsoles, useStore } from '../lib/store'
import { artUrl } from '../lib/text'
import { useRecentTitles } from '../lib/xbl'
import { formatDuration } from '../lib/stats'

const gb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(b >= 1e11 ? 0 : 1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`)

/** Everything installed on the console, with Store art; open a game's page or play it directly. */
export function LibraryScreen() {
  const s = useStore()
  const consoles = orderedConsoles(s.consoles, s.settings).filter((c) => c.powerState !== 'Unknown')
  const [consoleId, setConsoleId] = useState<string | null>(null)
  const target: ConsoleInfo | undefined = consoles.find((c) => c.serverId === consoleId) ?? consoles[0]
  const [apps, setApps] = useState<InstalledApp[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [art, setArt] = useState<Record<string, GameDetails>>({})
  // Pictures for items without a Store listing (built-in apps), from their Xbox Live title.
  const [titleArt, setTitleArt] = useState<Record<string, string>>({})
  const [kind, setKind] = useState<'games' | 'apps'>('games')
  const [sort, setSort] = useState<'recent' | 'played' | 'progress' | 'name' | 'size'>('recent')
  // Your progress and Xbox playtime, for installed games you've played recently.
  const recent = useRecentTitles(s.account.signedIn).data
  const mine = useMemo(() => new Map((recent ?? []).map((t) => [t.titleId, t])), [recent])
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (!target) return
    let live = true
    setApps(null)
    setError(null)
    void nx()
      .consoles.installed(target.serverId)
      .then((r) => {
        if (!live) return
        if (!r.ok) return setError(r.error.message)
        setApps(r.value)
        const ids = r.value.map((a) => a.productId).filter((x): x is string => !!x)
        const batches: Promise<Record<string, GameDetails>>[] = []
        for (let i = 0; i < ids.length; i += 60) batches.push(nx().store.products(ids.slice(i, i + 60)).then((d) => (d.ok ? d.value : {})))
        void Promise.all(batches).then(async (parts) => {
          const found: Record<string, GameDetails> = Object.assign({}, ...parts)
          if (!live) return
          setArt(found)
          const missing = r.value.filter((a) => !(a.productId && found[a.productId]?.boxArt)).slice(0, 30)
          for (const a of missing) {
            const t = await nx().titles.lookup(a.titleId)
            if (!live) return
            if (t.ok && t.value?.image) setTitleArt((m) => ({ ...m, [a.titleId]: t.value!.image! }))
          }
        })
      })
    return () => {
      live = false
    }
  }, [target?.serverId])

  // A game when the console says so, or when the Store lists it as a game.
  const isGame = (a: InstalledApp) => a.isGame || (!!a.productId && art[a.productId]?.kind === 'game')
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = (apps ?? []).filter((a) => (kind === 'games' ? isGame(a) : !isGame(a)) && (!q || a.name.toLowerCase().includes(q)))
    if (sort === 'name') return [...list].sort((a, b) => a.name.localeCompare(b.name))
    if (sort === 'size') return [...list].sort((a, b) => b.sizeBytes - a.sizeBytes)
    if (sort === 'played') return [...list].sort((a, b) => (mine.get(b.titleId)?.minutesPlayed ?? -1) - (mine.get(a.titleId)?.minutesPlayed ?? -1))
    if (sort === 'progress') return [...list].sort((a, b) => (mine.get(b.titleId)?.progress ?? -1) - (mine.get(a.titleId)?.progress ?? -1))
    return list
  }, [apps, kind, sort, query, art, mine])
  const totals = useMemo(() => ({ games: (apps ?? []).filter(isGame).length, apps: (apps ?? []).filter((a) => !isGame(a)).length }), [apps, art])
  const st = target?.storage

  return (
    <div className="page library">
      <div className="page-header">
        <div>
          <h1>Library</h1>
          <p>Everything installed on {target?.name ?? 'your console'}. Select a game for its page, or press Play.</p>
        </div>
        <div className="row">
          {consoles.length > 1 && (
            <select className="select" value={target?.serverId} onChange={(e) => setConsoleId(e.target.value)} aria-label="Console">
              {consoles.map((c) => (
                <option key={c.serverId} value={c.serverId}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {st && (st.total ?? 0) > 0 && (
        <div className="lib-storage" title={`${gb(st.free ?? 0)} free of ${gb(st.total ?? 0)}`}>
          <span className="bar">
            <i style={{ width: `${Math.round((((st.total ?? 0) - (st.free ?? 0)) / (st.total ?? 1)) * 100)}%` }} />
          </span>
          <span className="muted">
            {gb((st.total ?? 0) - (st.free ?? 0))} used · {gb(st.free ?? 0)} free
          </span>
        </div>
      )}

      <div className="lib-tools">
        <div className="chip-row" style={{ margin: 0 }} role="group" aria-label="Show">
          <button className={`chip ${kind === 'games' ? 'on' : ''}`} aria-pressed={kind === 'games'} onClick={() => setKind('games')}>
            Games {apps ? <span className="count">{totals.games}</span> : null}
          </button>
          <button className={`chip ${kind === 'apps' ? 'on' : ''}`} aria-pressed={kind === 'apps'} onClick={() => setKind('apps')}>
            Apps {apps ? <span className="count">{totals.apps}</span> : null}
          </button>
        </div>
        <div className="row" style={{ gap: 10 }}>
          <div className="lib-search">
            <Icon name="search" size={15} />
            <input className="input" placeholder="Search your library" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search your library" />
          </div>
          <select className="select" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort">
            <option value="recent">Recently played</option>
            <option value="played">Most played</option>
            <option value="progress">Achievement progress</option>
            <option value="name">Name</option>
            <option value="size">Size</option>
          </select>
        </div>
      </div>

      {error ? (
        <div className="empty" style={{ padding: '60px 0' }}>
          <Icon name="console" size={34} />
          <h2>Couldn't read the console's library</h2>
          <p className="muted">Make sure the console is on (or in Sleep) with Remote features enabled. {error}</p>
        </div>
      ) : apps === null ? (
        <div className="lib-grid">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="skeleton" style={{ aspectRatio: '3 / 4', borderRadius: 14 }} />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="empty" style={{ padding: '60px 0' }}>
          <Icon name="grid" size={34} />
          <h2>{query ? 'Nothing matches' : kind === 'games' ? 'No games installed' : 'No apps installed'}</h2>
        </div>
      ) : (
        <div className="lib-grid stagger">
          {shown.map((a, i) => {
            const d = a.productId ? art[a.productId] : undefined
            const img = d?.boxArt ?? titleArt[a.titleId]
            const ref = { name: d?.title ?? a.name, titleId: a.titleId, productId: a.productId, image: img }
            const t = mine.get(a.titleId)
            return (
              <div key={a.titleId + a.name} className="lib-tile" style={{ ['--i' as string]: Math.min(i, 14) }}>
                <button className="lib-open" onClick={(e) => openGame(s, ref, e.currentTarget.querySelector<HTMLElement>('.lib-art'))}>
                  <span className="lib-art" data-game-art={gameKey(ref)}>
                    {img ? <img src={artUrl(img, 360)} alt="" loading="lazy" /> : <span className="letter">{a.name.slice(0, 1)}</span>}
                  </span>
                  <strong>{a.name}</strong>
                  {t && (t.progress !== undefined || (t.minutesPlayed ?? 0) > 0) && (
                    <span className="lib-mine">
                      {t.progress !== undefined && (
                        <span className="lib-progress" aria-hidden>
                          <i style={{ width: `${t.progress}%` }} />
                        </span>
                      )}
                      {[t.progress !== undefined ? `${t.progress}%` : null, (t.minutesPlayed ?? 0) > 0 ? `${formatDuration(t.minutesPlayed! * 60_000)} played` : null].filter(Boolean).join(' · ')}
                    </span>
                  )}
                  <span className="muted">{[a.sizeBytes ? gb(a.sizeBytes) : null, a.lastActive ? `played ${new Date(a.lastActive).toLocaleDateString()}` : null].filter(Boolean).join(' · ')}</span>
                  <span className="sr-only">, open game page</span>
                </button>
                {isGame(a) && a.productId && (
                  <button className="lib-play" aria-label={`Play ${a.name}`} onClick={() => void playGame(s, target ?? null, { titleId: a.titleId, name: a.name, image: img, productId: a.productId, devices: [] })}>
                    <Icon name="play" size={16} />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

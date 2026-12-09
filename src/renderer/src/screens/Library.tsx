import { useEffect, useMemo, useState } from 'react'
import type { ConsoleInfo, GameDetails, InstalledApp } from '../../../shared/types'
import { Icon } from '../components/Icon'
import { Glyph } from '../components/Glyph'
import { nx } from '../lib/bridge'
import { gameKey, openGame } from '../lib/gameNav'
import { playGame } from '../lib/play'
import { primaryConsole, useStore } from '../lib/store'
import { fmt } from '../components/ui'
import { artUrl } from '../lib/text'
import { useRecentTitles } from '../lib/xbl'
import { formatDuration } from '../lib/stats'


/** Everything installed on the console, with Store art; open a game's page or play it directly. */
export function LibraryScreen() {
  const s = useStore()
  // The console chosen on Home: one console at a time, no picker here.
  const target: ConsoleInfo | null = primaryConsole(s.consoles, s.settings)
  const [apps, setApps] = useState<InstalledApp[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [art, setArt] = useState<Record<string, GameDetails>>({})
  // Pictures for items without a Store listing (built-in apps), from their Xbox Live title.
  const [titleArt, setTitleArt] = useState<Record<string, string>>({})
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
    // Games only (apps like video players live on the console), most recently played first.
    return (apps ?? []).filter((a) => isGame(a) && (!q || a.name.toLowerCase().includes(q)))
  }, [apps, query, art])
  const count = useMemo(() => (apps ?? []).filter(isGame).length, [apps, art])

  return (
    <div className="page library">
      <div className="page-header">
        <div>
          <h1>Games</h1>
          <p>{target ? `${apps ? `${count} game${count === 1 ? '' : 's'} on` : 'On'} ${target.name}` : 'Your games appear here once a console is found.'}</p>
        </div>
        <div className="lib-search">
          <Icon name="search" size={15} />
          <input className="input" placeholder="Find a game" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Find a game" />
        </div>
      </div>

      {!target ? (
        <div className="empty" style={{ padding: '60px 0' }}>
          <Glyph name="xbox-console-regular" size={40} />
          <h2>No console yet</h2>
          <p className="muted">Home shows how to get your Xbox ready.</p>
        </div>
      ) : error ? (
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
          <Glyph name="games-regular" size={40} />
          <h2>{query ? 'Nothing matches' : 'No games installed'}</h2>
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
                  {a.lastActive && <span className="muted">Played {fmt.ago(a.lastActive)}</span>}
                  <span className="sr-only">, open game page</span>
                </button>
                {a.productId && (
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

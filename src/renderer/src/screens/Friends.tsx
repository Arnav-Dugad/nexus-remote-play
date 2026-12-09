import { useEffect, useMemo, useState } from 'react'
import type { FriendInfo, TitleInfo } from '../../../shared/types'
import { Icon } from '../components/Icon'
import { fmt } from '../components/ui'
import { nx } from '../lib/bridge'
import { compareGames, filterFriends, headToHead, popularWithFriends, takeFriendFocus, takeMessagesView, type ComparedGame, type FriendFilter, type Matchup } from '../lib/friends'
import { gameKey, openGame } from '../lib/gameNav'
import { useSwr } from '../lib/swr'
import { useStore } from '../lib/store'
import { artUrl } from '../lib/text'
import { MessagesView } from './Messages'
import { cachedFriendGames, loadFriendGames, useFriends, useInbox, useProfile, useRecentTitles } from '../lib/xbl'

/** Everyone on your friends list: who is online, what they play, and how your progress compares. */
export function FriendsScreen() {
  const s = useStore()
  const all = useFriends(s.account.signedIn, 60_000)
  const friends = all.data ?? null
  const [filter, setFilter] = useState<FriendFilter>('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string | null>(() => takeFriendFocus())
  const [view, setView] = useState<'friends' | 'messages'>(() => (takeMessagesView() ? 'messages' : 'friends'))
  const unread = useInbox(s.account.signedIn, 120_000).data?.unread ?? 0
  const openFriend = (xuid: string) => {
    setFilter('all')
    setQuery('')
    setSelected(xuid)
    setView('friends')
  }
  const shown = useMemo(() => (friends ? filterFriends(friends, filter, query) : []), [friends, filter, query])
  const current = friends?.find((f) => f.xuid === selected) ?? null

  // Asked to show a friend while this page is already open (a notification was selected).
  useEffect(() => {
    const on = () => {
      const x = takeFriendFocus()
      if (x) {
        setFilter('all')
        setQuery('')
        setSelected(x)
        setView('friends')
      }
    }
    const onMessages = () => takeMessagesView() && setView('messages')
    window.addEventListener('nx-friend-focus', on)
    window.addEventListener('nx-messages', onMessages)
    return () => {
      window.removeEventListener('nx-friend-focus', on)
      window.removeEventListener('nx-messages', onMessages)
    }
  }, [])

  // Pick someone to show: the friend asked for, else the first one listed.
  useEffect(() => {
    if (friends && !current && shown.length) setSelected(shown[0].xuid)
  }, [friends, current, shown])

  const online = friends?.filter((f) => f.online).length ?? 0
  const playing = friends?.filter((f) => f.playing).length ?? 0

  return (
    <div className="page friends-page">
      <div className="page-header">
        <div>
          <h1>{view === 'messages' ? 'Messages' : 'Friends'}</h1>
          <p>
            {view === 'messages'
              ? unread
                ? `${unread} unread`
                : 'Your Xbox messages'
              : friends
                ? `${friends.length} friend${friends.length === 1 ? '' : 's'} · ${online} online · ${playing} playing`
                : 'Loading your friends…'}
          </p>
        </div>
        <div className="segmented view-switch" role="group" aria-label="Show">
          <button type="button" aria-pressed={view === 'friends'} onClick={() => setView('friends')}>
            Friends
          </button>
          <button type="button" aria-pressed={view === 'messages'} onClick={() => setView('messages')}>
            Messages
            {unread > 0 && (
              <span className="seg-badge">
                {unread}
                <span className="sr-only"> unread</span>
              </span>
            )}
          </button>
        </div>
      </div>

      {view === 'messages' ? (
        <MessagesView friends={friends} onOpenFriend={openFriend} />
      ) : friends && friends.length === 0 ? (
        <div className="empty" style={{ padding: '60px 0' }}>
          <Icon name="user" size={34} />
          <strong>No friends yet</strong>
          <span className="muted">Add friends on your Xbox or in the Xbox app and they'll show up here.</span>
        </div>
      ) : (
        <>
          <PopularRail friends={friends} />

          <div className="lib-tools">
            <div className="chip-row" style={{ margin: 0 }} role="group" aria-label="Show">
              {(
                [
                  ['all', 'All', friends?.length],
                  ['online', 'Online', online],
                  ['playing', 'Playing', playing],
                  ['favorites', 'Favorites', friends?.filter((f) => f.favorite).length]
                ] as [FriendFilter, string, number | undefined][]
              ).map(([k, label, n]) => (
                <button key={k} className={`chip ${filter === k ? 'on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>
                  {label} {n !== undefined && <span className="count">{n}</span>}
                </button>
              ))}
            </div>
            <div className="lib-search">
              <Icon name="search" size={15} />
              <input className="input" placeholder="Search gamertags or games" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search friends" />
            </div>
          </div>

          <div className="friends-layout">
            <div className="friends-list stagger">
              {friends === null
                ? [0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton" style={{ height: 68, borderRadius: 14 }} />)
                : shown.map((f, i) => <FriendRow key={f.xuid} f={f} i={i} on={f.xuid === selected} onPick={() => setSelected(f.xuid)} />)}
              {friends !== null && shown.length === 0 && <p className="muted">{query ? `Nobody matches "${query}".` : 'Nobody here right now.'}</p>}
            </div>
            {current && <FriendDetail key={current.xuid} f={current} />}
          </div>
        </>
      )}
    </div>
  )
}

function Pic({ f, size }: { f: FriendInfo; size: number }) {
  return (
    <span className="pic" style={{ width: size, height: size }}>
      {f.picture ? <img src={artUrl(f.picture, size * 2)} alt="" loading="lazy" /> : f.gamertag.slice(0, 1).toUpperCase()}
      {f.online && <i className={`presence ${f.playing ? 'playing' : ''}`} />}
    </span>
  )
}

function FriendRow({ f, i, on, onPick }: { f: FriendInfo; i: number; on: boolean; onPick: () => void }) {
  return (
    <button className={`friend-row ${on ? 'on' : ''} ${f.online ? 'online' : ''}`} style={{ ['--i' as string]: Math.min(i, 10) }} onClick={onPick} aria-current={on || undefined}>
      <Pic f={f} size={44} />
      <span className="friend-row-txt">
        <strong>
          {f.gamertag}
          {f.favorite && <Icon name="star" size={12} className="fav" />}
        </strong>
        <span className={f.playing ? 'playing' : ''}>{f.status}</span>
      </span>
      {f.gamerscore !== undefined && <span className="friend-gs">{f.gamerscore.toLocaleString()} G</span>}
    </button>
  )
}

function FriendDetail({ f }: { f: FriendInfo }) {
  const s = useStore()
  const theirs = useSwr<TitleInfo[]>(`friend.${f.xuid}`, () => nx().friends.games(f.xuid))
  const mine = useRecentTitles().data ?? []
  const { games, shared } = useMemo(() => compareGames(theirs.data ?? [], mine), [theirs.data, mine])
  return (
    <aside className="friend-detail side-card" aria-label={`${f.gamertag}`}>
      <div className="friend-hero">
        <Pic f={f} size={84} />
        <div className="col" style={{ gap: 4, minWidth: 0 }}>
          <h2>{f.gamertag}</h2>
          <span className={`friend-status ${f.playing ? 'playing' : ''}`}>{f.status}</span>
          <span className="muted friend-facts">
            {[f.gamerscore !== undefined ? `${f.gamerscore.toLocaleString()} Gamerscore` : null, f.friendsSince ? `Friends since ${new Date(f.friendsSince).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}` : null].filter(Boolean).join(' · ')}
          </span>
        </div>
      </div>

      {theirs.data && theirs.data.length > 0 && <HeadToHeadCard f={f} games={games} />}

      <div className="row between" style={{ alignItems: 'baseline' }}>
        <h3 style={{ margin: 0 }}>Recently played</h3>
        {theirs.data && theirs.data.length > 0 && <span className="muted" style={{ fontSize: 13 }}>{shared ? `${shared} game${shared === 1 ? '' : 's'} in common` : 'No games in common'}</span>}
      </div>

      {theirs.loading ? (
        <div className="col" style={{ gap: 8 }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton" style={{ height: 60, borderRadius: 12 }} />
          ))}
        </div>
      ) : !theirs.data || theirs.data.length === 0 ? (
        <p className="muted">{theirs.error ? `Couldn't load ${f.gamertag}'s games. Their privacy settings may hide them.` : `${f.gamertag} hasn't shared any games.`}</p>
      ) : (
        <ul className="vs-list">
          {games.slice(0, 14).map((g) => {
            const them = g.progress
            const you = g.mine?.progress
            return (
              <li key={g.titleId}>
                <button
                  className={`vs-row ${g.mine ? 'shared' : ''}`}
                  onClick={(e) => openGame(s, { name: g.name, titleId: g.mine?.titleId ?? g.titleId, productId: g.mine?.productId ?? g.productId, image: g.mine?.image ?? g.image }, e.currentTarget.querySelector<HTMLElement>('.vs-art'))}
                >
                  <span className="vs-art" data-game-art={gameKey(g)}>
                    {g.image ? <img src={artUrl(g.image, 120)} alt="" loading="lazy" /> : g.name.slice(0, 1)}
                  </span>
                  <span className="vs-txt">
                    <strong>{g.name}</strong>
                    <span className="vs-bars">
                      <Bar label={f.gamertag} value={them} tone="them" />
                      {g.mine && <Bar label="You" value={you} tone="you" />}
                    </span>
                  </span>
                  <span className="vs-when muted">{g.lastPlayed ? fmt.ago(g.lastPlayed) : ''}</span>
                  <span className="sr-only">, open game page</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </aside>
  )
}

/** You against one friend: Gamerscore, who leads in the games you both play, and where to race next. */
function HeadToHeadCard({ f, games }: { f: FriendInfo; games: ComparedGame[] }) {
  const s = useStore()
  const me = useProfile(s.account.signedIn).data
  const h = useMemo(() => headToHead(games), [games])
  const you = me?.gamerscore
  const them = f.gamerscore
  const share = you !== undefined && them !== undefined && you + them > 0 ? Math.round((you / (you + them)) * 100) : null
  const verdict =
    h.compared === 0
      ? 'No shared games with progress to compare yet.'
      : h.youLead > h.theyLead
        ? `You lead in ${h.youLead} of ${h.compared} game${h.compared === 1 ? '' : 's'} you both play.`
        : h.theyLead > h.youLead
          ? `${f.gamertag} leads in ${h.theyLead} of ${h.compared} game${h.compared === 1 ? '' : 's'} you both play.`
          : `Dead even across ${h.compared} game${h.compared === 1 ? '' : 's'} you both play.`
  const open = (m: Matchup) => openGame(s, { name: m.game.name, titleId: m.game.mine?.titleId ?? m.game.titleId, productId: m.game.mine?.productId ?? m.game.productId, image: m.game.mine?.image ?? m.game.image })
  const facts = [
    h.closest && { key: 'closest', icon: 'bolt', label: 'Closest race', m: h.closest },
    h.catchUp && h.catchUp !== h.closest && { key: 'catch', icon: 'trophy', label: 'Catch up in', m: h.catchUp },
    h.best && h.best !== h.closest && { key: 'best', icon: 'star', label: 'Your best lead', m: h.best }
  ].filter(Boolean) as { key: string; icon: string; label: string; m: Matchup }[]
  return (
    <section className="h2h" aria-label={`You and ${f.gamertag}, head to head`}>
      <div className="h2h-top">
        <span className="h2h-side">
          <span className="h2h-who">You</span>
          <b>{you !== undefined ? you.toLocaleString() : '—'}</b>
          <span className="h2h-unit">Gamerscore</span>
        </span>
        <span className="h2h-tally" aria-label={`Games led: you ${h.youLead}, ${f.gamertag} ${h.theyLead}`}>
          <b className={h.youLead > h.theyLead ? 'win' : ''}>{h.youLead}</b>
          <i>–</i>
          <b className={h.theyLead > h.youLead ? 'win' : ''}>{h.theyLead}</b>
        </span>
        <span className="h2h-side them">
          <span className="h2h-who">{f.gamertag}</span>
          <b>{them !== undefined ? them.toLocaleString() : '—'}</b>
          <span className="h2h-unit">Gamerscore</span>
        </span>
      </div>
      {share !== null && (
        <span className="h2h-gs" role="img" aria-label={`Gamerscore share: you ${share}%, ${f.gamertag} ${100 - share}%`}>
          <i style={{ width: `${share}%` }} />
        </span>
      )}
      <p className="h2h-verdict">{verdict}</p>
      {facts.length > 0 && (
        <ul className="h2h-facts">
          {facts.map((x) => (
            <li key={x.key}>
              <button onClick={() => open(x.m)}>
                <Icon name={x.icon as never} size={14} />
                <span className="h2h-fact-label">{x.label}</span>
                <strong>{x.m.game.name}</strong>
                <span className="h2h-fact-score">
                  {x.m.you}% <span className="muted">vs</span> {x.m.them}%
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Bar({ label, value, tone }: { label: string; value: number | undefined; tone: 'them' | 'you' }) {
  return (
    <span className={`vs-bar ${tone}`}>
      <span className="vs-who">{label}</span>
      <span className="vs-track">
        <i style={{ width: `${value ?? 0}%` }} />
      </span>
      <b>{value === undefined ? '—' : `${value}%`}</b>
    </span>
  )
}

/** Games your friends played most this month, each with the friends who played it. */
function PopularRail({ friends }: { friends: FriendInfo[] | null }) {
  const s = useStore()
  const [games, setGames] = useState<Map<string, TitleInfo[]>>(new Map())
  useEffect(() => {
    if (!friends?.length) return
    let live = true
    const list = friends.slice(0, 16)
    // Cached lists first (instant), then fresh ones, four friends at a time.
    setGames(new Map(list.map((f) => [f.xuid, cachedFriendGames(f.xuid) ?? []])))
    void (async () => {
      for (let i = 0; i < list.length && live; i += 4) {
        const got = await Promise.all(list.slice(i, i + 4).map((f) => loadFriendGames(f.xuid).catch(() => undefined)))
        if (!live) return
        setGames((m) => {
          const next = new Map(m)
          list.slice(i, i + 4).forEach((f, j) => got[j] && next.set(f.xuid, got[j]!))
          return next
        })
      }
    })()
    return () => {
      live = false
    }
  }, [friends?.map((f) => f.xuid).join()])
  const popular = useMemo(() => (friends ? popularWithFriends(friends, games) : []), [friends, games])
  if (!popular.length) return null
  return (
    <section aria-label="Popular with your friends">
      <h2 className="rail-title">
        Popular with your friends <span className="rail-count">played in the last 30 days</span>
      </h2>
      <div className="popular-rail stagger">
        {popular.map((g, i) => (
          <button
            key={g.titleId}
            className="popular-card"
            style={{ ['--i' as string]: Math.min(i, 10) }}
            onClick={(e) => openGame(s, { name: g.name, titleId: g.titleId, productId: g.productId, image: g.image }, e.currentTarget.querySelector<HTMLElement>('.popular-art'))}
          >
            <span className="popular-art" data-game-art={gameKey(g)}>
              {g.image ? <img src={artUrl(g.image, 300)} alt="" loading="lazy" /> : <span className="letter">{g.name.slice(0, 1)}</span>}
            </span>
            <strong>{g.name}</strong>
            <span className="popular-who">
              <span className="friend-faces" aria-hidden>
                {g.players.slice(0, 4).map((p) => (
                  <span key={p.xuid} className="friend-face">
                    {p.picture ? <img src={artUrl(p.picture, 48)} alt="" /> : p.gamertag.slice(0, 1)}
                  </span>
                ))}
              </span>
              <span>
                {g.players.length === 1 ? g.players[0].gamertag : `${g.players.length} friends`} · {fmt.ago(g.lastPlayed)}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

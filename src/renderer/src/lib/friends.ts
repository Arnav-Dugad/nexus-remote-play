import type { FriendInfo, TitleInfo } from '../../../shared/types'

export type FriendFilter = 'all' | 'online' | 'playing' | 'favorites'

/** Friends matching a filter and a gamertag / game search, in the order Xbox Live ranks them. */
export function filterFriends(list: FriendInfo[], filter: FriendFilter, query = ''): FriendInfo[] {
  const q = query.trim().toLowerCase()
  return list.filter(
    (f) =>
      (filter === 'all' || (filter === 'online' && f.online) || (filter === 'playing' && !!f.playing) || (filter === 'favorites' && f.favorite)) &&
      (!q || f.gamertag.toLowerCase().includes(q) || (f.playing ?? '').toLowerCase().includes(q))
  )
}

export interface ComparedGame extends TitleInfo {
  /** Your own progress in the same game (by title ID or, failing that, exact name). */
  mine?: TitleInfo
}

/** A friend's games, each with your progress when you play it too; shared games counted. */
export function compareGames(theirs: TitleInfo[], mine: TitleInfo[]): { games: ComparedGame[]; shared: number } {
  const byId = new Map(mine.map((t) => [t.titleId, t]))
  const byName = new Map(mine.map((t) => [t.name.toLowerCase(), t]))
  const games = theirs.map((t) => ({ ...t, mine: byId.get(t.titleId) ?? byName.get(t.name.toLowerCase()) }))
  return { games, shared: games.filter((g) => g.mine).length }
}

let focus: string | null = null
/** Opens the Friends page on one friend (set before navigating). */
export const focusFriend = (xuid: string | null) => void (focus = xuid)
export const takeFriendFocus = (): string | null => {
  const f = focus
  focus = null
  return f
}

export interface PopularGame {
  titleId: string
  name: string
  image?: string
  productId?: string
  /** Friends who played it in the window, most recent first. */
  players: FriendInfo[]
  lastPlayed: number
}

/**
 * Games the most friends played in the last `days` days (then the most recent first), from each
 * friend's recently played list.
 */
export function popularWithFriends(friends: FriendInfo[], games: Map<string, TitleInfo[]>, now = Date.now(), days = 30, limit = 8): PopularGame[] {
  const since = now - days * 86_400_000
  const by = new Map<string, PopularGame & { when: Map<string, number> }>()
  for (const f of friends) {
    for (const t of games.get(f.xuid) ?? []) {
      if (!t.lastPlayed || t.lastPlayed < since) continue
      const key = t.titleId
      const g = by.get(key) ?? { titleId: t.titleId, name: t.name, image: t.image, productId: t.productId, players: [], lastPlayed: 0, when: new Map<string, number>() }
      if (!g.when.has(f.xuid)) {
        g.when.set(f.xuid, t.lastPlayed)
        g.players.push(f)
      }
      g.lastPlayed = Math.max(g.lastPlayed, t.lastPlayed)
      g.image ??= t.image
      by.set(key, g)
    }
  }
  return [...by.values()]
    .map(({ when, ...g }) => ({ ...g, players: [...g.players].sort((a, b) => (when.get(b.xuid) ?? 0) - (when.get(a.xuid) ?? 0)) }))
    .sort((a, b) => b.players.length - a.players.length || b.lastPlayed - a.lastPlayed)
    .slice(0, limit)
}

/** Friends who have this game in their recently played list (by title ID or exact name), most recent first. */
export function friendsWhoPlayed(friends: FriendInfo[], games: Map<string, TitleInfo[]>, titleId: string | undefined, name: string): { friend: FriendInfo; game: TitleInfo }[] {
  const n = name.toLowerCase()
  const out: { friend: FriendInfo; game: TitleInfo }[] = []
  for (const f of friends) {
    const g = (games.get(f.xuid) ?? []).find((t) => (titleId && t.titleId === titleId) || t.name.toLowerCase() === n)
    if (g) out.push({ friend: f, game: g })
  }
  return out.sort((a, b) => (b.game.lastPlayed ?? 0) - (a.game.lastPlayed ?? 0))
}

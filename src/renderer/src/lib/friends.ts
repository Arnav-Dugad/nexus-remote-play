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

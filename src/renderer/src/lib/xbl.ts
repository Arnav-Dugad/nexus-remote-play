import type { AchievementSummary, FriendInfo, MessageInbox, NowPlaying, PlayerProfile, TitleInfo, XboxStatusInfo } from '../../../shared/types'
import { nx } from './bridge'
import { peek, revalidate, useSwr } from './swr'

/** Xbox Live data with instant cached answers (see swr.ts). `enabled` false pauses the request. */
export const useRecentTitles = (enabled = true) => useSwr<TitleInfo[]>(enabled ? 'titles' : null, () => nx().titles.recent())
export const useProfile = (enabled = true) => useSwr<PlayerProfile>(enabled ? 'profile' : null, () => nx().profile.get())
/** Xbox messages inbox, read-only. Kept in memory only (never saved with the rest of the cache). */
export const useInbox = (enabled = true, refreshMs = 60_000) => useSwr<MessageInbox>(enabled ? 'messages' : null, () => nx().messages.inbox(), { persist: false, refreshMs })
export const useFriends = (enabled = true, refreshMs?: number) => useSwr<FriendInfo[]>(enabled ? 'friends' : null, () => nx().friends.list(true), { refreshMs })
export const useAchievements = (titleId: string | null | undefined) =>
  useSwr<AchievementSummary>(titleId && /^\d{1,12}$/.test(titleId) ? `ach.${titleId}` : null, () => nx().titles.achievements(titleId!))
/** Games running on the user's consoles; never persisted (an old answer would be misleading). */
export const useNowPlaying = (enabled = true) => useSwr<NowPlaying[]>(enabled ? 'nowPlaying' : null, () => nx().titles.nowPlaying(), { persist: false, refreshMs: 30_000 })

/** Whether a presence entry can belong to this console model. */
export const sameFamily = (consoleType: string, family: NowPlaying['family']) => (/series/i.test(consoleType) ? family === 'series' : /one/i.test(consoleType) ? family === 'one' : false)

/** A game's achievements outside React: refreshes the shared cache, then returns what it holds. */
export async function loadAchievements(titleId: string): Promise<AchievementSummary | undefined> {
  await revalidate(`ach.${titleId}`, () => nx().titles.achievements(titleId))
  return peek<AchievementSummary>(`ach.${titleId}`)
}
export const cachedAchievements = (titleId: string) => peek<AchievementSummary>(`ach.${titleId}`)

/**
 * What a console is running, from the player's presence. Presence names the console family only,
 * so with two switched-on consoles of the same family the answer is unknown (null).
 */
export function runningOn(c: { consoleType: string; powerState: string }, now: NowPlaying[] | undefined, consoles: { consoleType: string; powerState: string }[]): NowPlaying | null {
  if (c.powerState !== 'On' || !now?.length) return null
  const np = now.find((n) => sameFamily(c.consoleType, n.family))
  if (!np) return null
  return consoles.filter((x) => x.powerState === 'On' && sameFamily(x.consoleType, np.family)).length > 1 ? null : np
}

/** A friend's recently played games through the shared cache (same key as the Friends page). */
export async function loadFriendGames(xuid: string): Promise<TitleInfo[] | undefined> {
  await revalidate(`friend.${xuid}`, () => nx().friends.games(xuid))
  return peek<TitleInfo[]>(`friend.${xuid}`)
}
export const cachedFriendGames = (xuid: string) => peek<TitleInfo[]>(`friend.${xuid}`)

/** Xbox Live's own service status (public), refreshed every five minutes; never persisted. */
export const useXboxStatus = (enabled = true) => useSwr<XboxStatusInfo>(enabled ? 'xboxStatus' : null, () => nx().app.xboxStatus(), { persist: false, refreshMs: 300_000 })

/** Service areas that decide whether Remote Play can work (sign-in, remote play, devices and networking). */
export const streamingIssues = (s: XboxStatusInfo | undefined) => (s?.issues ?? []).filter((i) => /sign-?in|account|remote play|cloud gaming|devices|networking/i.test(i.service))

export const XBOX_STATUS_PAGE = 'https://support.xbox.com/xbox-live-status'

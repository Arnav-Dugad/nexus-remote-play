import type { AchievementSummary, FriendInfo, NowPlaying, PlayerProfile, TitleInfo } from '../../../shared/types'
import { nx } from './bridge'
import { peek, revalidate, useSwr } from './swr'

/** Xbox Live data with instant cached answers (see swr.ts). `enabled` false pauses the request. */
export const useRecentTitles = (enabled = true) => useSwr<TitleInfo[]>(enabled ? 'titles' : null, () => nx().titles.recent())
export const useProfile = (enabled = true) => useSwr<PlayerProfile>(enabled ? 'profile' : null, () => nx().profile.get())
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

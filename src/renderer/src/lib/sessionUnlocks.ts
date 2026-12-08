import type { AchievementInfo } from '../../../shared/types'

/**
 * Achievements unlocked during a stream: what was already unlocked when each game was first seen
 * in the session, compared with the list afterwards.
 */
interface Baseline {
  titleId: string
  name: string
  ids: Set<string>
}

const baselines = new Map<string, Baseline>()

/** Remembers a game's unlocked achievements the first time it appears in this session. */
export function noteBaseline(titleId: string, name: string, list: AchievementInfo[]): void {
  if (baselines.has(titleId)) return
  baselines.set(titleId, { titleId, name, ids: new Set(list.filter((a) => a.unlocked).map((a) => a.id)) })
}

export const sessionBaselines = (): Baseline[] => [...baselines.values()]
export const clearBaselines = (): void => baselines.clear()

/** Achievements unlocked now that were not unlocked at the start. Exported for tests. */
export function newUnlocks(before: Set<string>, after: AchievementInfo[]): AchievementInfo[] {
  return after.filter((a) => a.unlocked && !before.has(a.id)).sort((a, b) => (b.unlockedAt ?? 0) - (a.unlockedAt ?? 0))
}

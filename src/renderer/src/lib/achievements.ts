import type { AchievementInfo } from '../../../shared/types'

export type AchievementFilter = 'easiest' | 'locked' | 'unlocked' | 'rarest'

/**
 * Orders and filters a game's achievements for the achievement hunter.
 * - easiest: locked ones most players already have first (the likeliest next unlocks)
 * - locked: locked, highest Gamerscore first
 * - unlocked: newest unlock first
 * - rarest: unlocked, rarest first
 * Locked secret achievements stay listed (their name is all Xbox Live gives). The query matches
 * name and description, case-insensitively.
 */
export function achievementView(list: AchievementInfo[], filter: AchievementFilter, query = ''): AchievementInfo[] {
  const q = query.trim().toLowerCase()
  const match = (a: AchievementInfo) => !q || a.name.toLowerCase().includes(q) || a.description.toLowerCase().includes(q)
  const rarity = (a: AchievementInfo, missing: number) => (a.rarity === undefined ? missing : a.rarity)
  const byName = (a: AchievementInfo, b: AchievementInfo) => a.name.localeCompare(b.name)
  const out = list.filter(match)
  switch (filter) {
    case 'easiest':
      return out.filter((a) => !a.unlocked).sort((a, b) => rarity(b, -1) - rarity(a, -1) || a.gamerscore - b.gamerscore || byName(a, b))
    case 'locked':
      return out.filter((a) => !a.unlocked).sort((a, b) => b.gamerscore - a.gamerscore || byName(a, b))
    case 'unlocked':
      return out.filter((a) => a.unlocked).sort((a, b) => (b.unlockedAt ?? 0) - (a.unlockedAt ?? 0) || byName(a, b))
    case 'rarest':
      return out.filter((a) => a.unlocked).sort((a, b) => rarity(a, 101) - rarity(b, 101) || byName(a, b))
  }
}

/** Plain-language rarity: "Rare" under 10 % (Xbox Live's own category), "Ultra rare" under 1 %, else none. */
export function rarityTier(pct: number | undefined): 'ultra' | 'rare' | null {
  if (pct === undefined) return null
  if (pct < 1) return 'ultra'
  if (pct < 10) return 'rare'
  return null
}

/** "0.4%", "12%", "<0.1%". */
export function formatRarity(pct: number): string {
  if (pct < 0.1) return '<0.1%'
  // Rounded down below 10 %, so a rare 9.96 % never reads as "10%".
  if (pct < 10) return `${Math.floor(pct * 10) / 10}%`
  return `${Math.round(pct)}%`
}

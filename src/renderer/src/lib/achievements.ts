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

export interface GameUnlock extends AchievementInfo {
  game: string
  titleId: string
}

/** Every unlocked achievement across several games, each tagged with its game. */
export function unlockedAcross(games: { name: string; titleId: string; list: AchievementInfo[] }[]): GameUnlock[] {
  return games.flatMap((g) => g.list.filter((a) => a.unlocked).map((a) => ({ ...a, game: g.name, titleId: g.titleId })))
}

/**
 * The newest unlocks grouped by day ("Today", "Yesterday", "3 Dec"), and how many achievements
 * and how much Gamerscore were earned in the current calendar month.
 */
export function recentUnlocks(all: GameUnlock[], now = Date.now(), limit = 12): { days: { label: string; items: GameUnlock[] }[]; month: { count: number; gamerscore: number } } {
  const dated = all.filter((a) => a.unlockedAt).sort((a, b) => b.unlockedAt! - a.unlockedAt!)
  const today = new Date(now)
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const t0 = startOf(today)
  const label = (ms: number) => {
    // Rounding keeps 23- and 25-hour (daylight saving) days right.
    const daysAgo = Math.round((t0 - startOf(new Date(ms))) / 86_400_000)
    if (daysAgo === 0) return 'Today'
    if (daysAgo === 1) return 'Yesterday'
    return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(new Date(ms).getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) })
  }
  const days: { label: string; items: GameUnlock[] }[] = []
  for (const a of dated.slice(0, limit)) {
    const l = label(a.unlockedAt!)
    const last = days[days.length - 1]
    if (last?.label === l) last.items.push(a)
    else days.push({ label: l, items: [a] })
  }
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1).getTime()
  const inMonth = dated.filter((a) => a.unlockedAt! >= monthStart && a.unlockedAt! <= now)
  return { days, month: { count: inMonth.length, gamerscore: inMonth.reduce((n, a) => n + a.gamerscore, 0) } }
}

/**
 * "Easy wins": locked achievements across several games that most players already have
 * (highest rarity percentage first), at most `perGame` from any one game so the list stays varied.
 */
export function easyWins(games: { name: string; titleId: string; list: AchievementInfo[] }[], limit = 6, perGame = 2): GameUnlock[] {
  const all = games
    .flatMap((g) => g.list.filter((a) => !a.unlocked && a.rarity !== undefined).map((a) => ({ ...a, game: g.name, titleId: g.titleId })))
    .sort((a, b) => b.rarity! - a.rarity! || b.gamerscore - a.gamerscore)
  const used = new Map<string, number>()
  const out: GameUnlock[] = []
  for (const a of all) {
    const n = used.get(a.titleId) ?? 0
    if (n >= perGame) continue
    used.set(a.titleId, n + 1)
    out.push(a)
    if (out.length >= limit) break
  }
  return out
}

/** Search pages with guides for one achievement (opened in the browser). Exported for tests. */
export function guideLinks(game: string, achievement: string): { video: string; tips: string } {
  const q = `${game} ${achievement}`.replace(/\s+/g, ' ').trim()
  return {
    video: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${q} achievement guide`)}`,
    tips: `https://www.trueachievements.com/searchresults.aspx?search=${encodeURIComponent(q)}`
  }
}

import type { TitleInfo } from '../../../shared/types'
import { currentScope } from './swr'

/**
 * Xbox Live only reports total minutes per game, so the week's playtime comes from daily
 * snapshots of those totals: the difference between today and a week ago is what was played.
 * Kept per account in localStorage for 60 days; only title IDs, names and minute counts.
 */
export type PlayLog = Record<string, Record<string, { name: string; minutes: number }>>

const DAYS_KEPT = 60
const key = () => `nx.playlog.${currentScope()}`
export const dayOf = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Adds today's totals to a log (pure; exported for tests). The latest numbers of the day win. */
export function addSnapshot(log: PlayLog, titles: TitleInfo[], now = Date.now()): PlayLog {
  const today: Record<string, { name: string; minutes: number }> = {}
  for (const t of titles) if ((t.minutesPlayed ?? 0) > 0) today[t.titleId] = { name: t.name, minutes: t.minutesPlayed! }
  if (!Object.keys(today).length) return log
  const next: PlayLog = { ...log, [dayOf(now)]: { ...(log[dayOf(now)] ?? {}), ...today } }
  const cutoff = dayOf(now - DAYS_KEPT * 86_400_000)
  for (const d of Object.keys(next)) if (d < cutoff) delete next[d]
  return next
}

/**
 * Minutes played since the oldest snapshot inside the last `days` days (at least a day old), per
 * game, most first. Null until there is an older snapshot to compare with.
 */
export function playedSince(log: PlayLog, now = Date.now(), days = 7): { since: string; total: number; games: { titleId: string; name: string; minutes: number }[] } | null {
  const today = dayOf(now)
  const from = dayOf(now - days * 86_400_000)
  const older = Object.keys(log).filter((d) => d >= from && d < today).sort()
  const latestDay = Object.keys(log).filter((d) => d <= today).sort().pop()
  if (!older.length || !latestDay || latestDay === older[0]) return null
  const base = log[older[0]]
  const latest = log[latestDay]
  const games = Object.entries(latest)
    .map(([titleId, v]) => ({ titleId, name: v.name, minutes: Math.max(0, v.minutes - (base[titleId]?.minutes ?? 0)) }))
    // A game first seen after the baseline counts only if it was in the log before (else its whole history would count).
    .filter((g) => g.minutes > 0 && base[g.titleId] !== undefined)
    .sort((a, b) => b.minutes - a.minutes)
  return { since: older[0], total: games.reduce((n, g) => n + g.minutes, 0), games }
}

export function loadLog(): PlayLog {
  try {
    return JSON.parse(localStorage.getItem(key()) ?? '{}') as PlayLog
  } catch {
    return {}
  }
}

/** Records today's totals for the signed-in account (no-op when signed out). */
export function recordPlaytime(titles: TitleInfo[]): PlayLog {
  if (!currentScope()) return {}
  const next = addSnapshot(loadLog(), titles)
  try {
    localStorage.setItem(key(), JSON.stringify(next))
  } catch {
    /* storage full: the week view just stays empty */
  }
  return next
}

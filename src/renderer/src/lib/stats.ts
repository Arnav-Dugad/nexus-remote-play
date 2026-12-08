/** Play statistics from session history (pure, for the Profile page and tests). */
export interface StatSession {
  startedAt: number
  endedAt: number
  summary: { title?: string; medianRttMs: number | null; stabilityScore?: number | null; resolutionsSeen?: { resolution: string; seconds: number }[] }
}

export interface PlayStats {
  sessions: number
  totalMs: number
  weekMs: number
  /** Most played games first (sessions without a detected game are left out). */
  perGame: { name: string; ms: number }[]
  /** One entry per calendar day, oldest first, ending today. */
  days: { date: string; label: string; ms: number }[]
  /** Share of streamed time received at 1080p or above (0–1), null without data. */
  hdShare: number | null
  medianRttMs: number | null
  avgStability: number | null
}

const DAY = 86_400_000
const dayKey = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function playStats(sessions: StatSession[], now = Date.now(), dayCount = 14): PlayStats {
  const valid = sessions.filter((s) => s.endedAt > s.startedAt)
  const byGame = new Map<string, number>()
  const byDay = new Map<string, number>()
  let totalMs = 0
  let weekMs = 0
  let hd = 0
  let measured = 0
  const rtts: number[] = []
  const stab: number[] = []
  for (const s of valid) {
    const ms = s.endedAt - s.startedAt
    totalMs += ms
    weekMs += Math.max(0, s.endedAt - Math.max(s.startedAt, now - 7 * DAY))
    if (s.summary.title) byGame.set(s.summary.title, (byGame.get(s.summary.title) ?? 0) + ms)
    // Attribute time to the day each session started (sessions rarely cross midnight).
    byDay.set(dayKey(s.startedAt), (byDay.get(dayKey(s.startedAt)) ?? 0) + ms)
    for (const r of s.summary.resolutionsSeen ?? []) {
      const h = Number(r.resolution.split('x')[1])
      if (!Number.isFinite(h)) continue
      measured += r.seconds
      if (h >= 1000) hd += r.seconds
    }
    if (s.summary.medianRttMs !== null && s.summary.medianRttMs !== undefined) rtts.push(s.summary.medianRttMs)
    if (typeof s.summary.stabilityScore === 'number') stab.push(s.summary.stabilityScore)
  }
  const days: PlayStats['days'] = []
  for (let i = dayCount - 1; i >= 0; i--) {
    const t = now - i * DAY
    const d = new Date(t)
    days.push({ date: dayKey(t), label: d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }), ms: byDay.get(dayKey(t)) ?? 0 })
  }
  rtts.sort((a, b) => a - b)
  return {
    sessions: valid.length,
    totalMs,
    weekMs,
    perGame: [...byGame.entries()].sort((a, b) => b[1] - a[1]).map(([name, ms]) => ({ name, ms })),
    days,
    hdShare: measured ? hd / measured : null,
    medianRttMs: rtts.length ? rtts[Math.floor(rtts.length / 2)] : null,
    avgStability: stab.length ? Math.round(stab.reduce((a, b) => a + b, 0) / stab.length) : null
  }
}

/** "3 h 12 m", "45 m", "0 m". */
export function formatDuration(ms: number): string {
  // Under a minute reads in seconds ("45 s"), never "0 m".
  if (ms > 0 && ms < 59_500) return `${Math.max(1, Math.round(ms / 1000))} s`
  const mins = Math.round(ms / 60_000)
  if (mins < 60) return `${mins} m`
  const h = Math.floor(mins / 60)
  if (h >= 10) return `${h.toLocaleString()} h`
  return mins % 60 ? `${h} h ${mins % 60} m` : `${h} h`
}

/**
 * The next round Gamerscore to aim for: every 1,000 below 10,000, every 5,000 below 100,000, then
 * every 10,000. `pct` is the way from the previous milestone to the next.
 */
export function nextMilestone(gs: number): { target: number; remaining: number; pct: number } {
  const step = gs < 10_000 ? 1_000 : gs < 100_000 ? 5_000 : 10_000
  const target = (Math.floor(gs / step) + 1) * step
  const prev = target - step
  return { target, remaining: target - gs, pct: Math.round(((gs - prev) / step) * 100) }
}

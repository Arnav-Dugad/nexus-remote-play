/** Pure text helpers shared by UI components (unit-tested). */

/** Subsequence fuzzy score: higher is better; -1 means no match. */
export function fuzzyScore(query: string, text: string): number {
  const q = query.toLowerCase().trim()
  if (!q) return 0
  const t = text.toLowerCase()
  const direct = t.indexOf(q)
  if (direct >= 0) return 1000 - direct * 2 - (t.length - q.length) * 0.1
  let score = 0
  let ti = 0
  let streak = 0
  for (const ch of q) {
    if (ch === ' ') continue
    const found = t.indexOf(ch, ti)
    if (found < 0) return -1
    streak = found === ti ? streak + 1 : 0
    score += 10 + streak * 5 - (found - ti)
    ti = found + 1
  }
  return score
}

/** Extracts the "## <version>" section from the bundled CHANGELOG. */
export function releaseNotes(markdown: string, version: string): string | null {
  const lines = markdown.split(/\r?\n/)
  const start = lines.findIndex((l) => l.startsWith(`## ${version} `) || l.trim() === `## ${version}`)
  if (start < 0) return null
  const end = lines.findIndex((l, i) => i > start && l.startsWith('## '))
  return lines
    .slice(start + 1, end < 0 ? undefined : end)
    .join('\n')
    .trim()
}


/**
 * Fires once when a condition has been held continuously for `ms`, then re-arms only after it is
 * released (a long hold never repeats). Feed it the current state and time on every poll.
 */
export function holdTrigger(ms: number): (held: boolean, now: number) => boolean {
  let since = 0
  let fired = false
  return (held, now) => {
    if (!held) {
      since = 0
      fired = false
      return false
    }
    if (!since) since = now || 1
    if (!fired && now - since >= ms) {
      fired = true
      return true
    }
    return false
  }
}

/** "3 h 12 m played this week · mostly Forza" from session history (last 7 days); null when nothing was played. */
export function weekSummary(sessions: { startedAt: number; endedAt: number; summary: { title?: string } }[], now = Date.now()): string | null {
  const since = now - 7 * 86_400_000
  const byTitle = new Map<string, number>()
  let total = 0
  for (const s of sessions) {
    if (s.endedAt < since || s.endedAt <= s.startedAt) continue
    const ms = s.endedAt - Math.max(s.startedAt, since)
    total += ms
    if (s.summary.title) byTitle.set(s.summary.title, (byTitle.get(s.summary.title) ?? 0) + ms)
  }
  if (total < 60_000) return null
  const mins = Math.round(total / 60_000)
  const time = mins >= 60 ? `${Math.floor(mins / 60)} h${mins % 60 ? ` ${mins % 60} m` : ''}` : `${mins} m`
  const top = [...byTitle.entries()].sort((a, b) => b[1] - a[1])[0]
  return `${time} played this week${top ? ` · mostly ${top[0]}` : ''}`
}

/**
 * Store image resized by the Store image service. Other URLs are returned unchanged: the Xbox Live
 * image service (images-eds-ssl.xboxlive.com) answers 400 to size parameters, and data:/blob: URLs
 * have none.
 */
export function artUrl(url: string, size: number): string {
  if (!/^https:\/\/store-images\.s-microsoft\.com\//i.test(url)) return url
  return `${url}${url.includes('?') ? '&' : '?'}w=${size}&h=${size}`
}

/**
 * Release notes for every version newer than `lastSeen` up to `current` (the changelog is newest
 * first), so someone skipping several updates sees all of them. Unknown or empty `lastSeen` shows
 * only `current`. At most `max` versions are returned; `more` counts the ones left out.
 */
export function notesSince(markdown: string, current: string, lastSeen: string, max = 8): { sections: { version: string; notes: string }[]; more: number } {
  const versions = [...markdown.matchAll(/^## (\d+\.\d+\.\d+)\b/gm)].map((m) => m[1])
  const from = versions.indexOf(current)
  if (from < 0) return { sections: [], more: 0 }
  const until = lastSeen ? versions.indexOf(lastSeen) : -1
  const wanted = until > from ? versions.slice(from, until) : [current]
  const sections = wanted
    .slice(0, max)
    .map((v) => ({ version: v, notes: releaseNotes(markdown, v) ?? '' }))
    .filter((s) => s.notes)
  return { sections, more: Math.max(0, wanted.length - max) }
}

/** Compares dotted numeric versions: negative if a < b, 0 if equal, positive if a > b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0)
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return d
  }
  return 0
}

/**
 * The headline features of one version's notes: bold headings ("**Friends page**") and bold
 * bullet leads ("- **Mini player** …"); failing those, the first bullet, shortened.
 */
export function noteHighlights(notes: string, max = 4): string[] {
  const out: string[] = []
  for (const line of notes.split(/\r?\n/)) {
    const head = /^\*\*([^*]+)\*\*/.exec(line.trim())
    const lead = /^- \*\*([^*]+)\*\*/.exec(line.trim())
    const t = (head ?? lead)?.[1]?.trim()
    if (t && !out.includes(t)) out.push(t)
  }
  if (!out.length) {
    const first = notes.split(/\r?\n/).find((l) => l.startsWith('- '))
    if (first) {
      const plain = first.slice(2).replace(/\*\*|`/g, '')
      out.push(plain.length > 70 ? `${plain.slice(0, 67).trimEnd()}…` : plain)
    }
  }
  return out.slice(0, max)
}

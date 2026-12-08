import { request } from './http'

export interface XboxServiceIssue {
  /** Service area, e.g. "Cloud gaming & remote play". */
  service: string
  /** Affected scenarios, e.g. "Launching cloud games". */
  scenarios: string[]
  /** Xbox's severity name ("Limited", "Major"…). */
  level: string
}

export interface XboxStatus {
  /** True when no service area reports a problem. */
  ok: boolean
  issues: XboxServiceIssue[]
  checkedAt: number
}

// Areas that decide whether Remote Play can work at all; the rest are reported but not alerted.
export const STREAMING_AREAS = /sign-?in|account|remote play|cloud gaming|devices|networking/i

/** Reads Xbox's public service status (servicestatusv6 JSON). Exported for tests. */
export function parseXboxStatus(json: unknown, now = Date.now()): XboxStatus {
  const core = (json as { CoreServices?: unknown })?.CoreServices
  const issues: XboxServiceIssue[] = []
  if (Array.isArray(core)) {
    for (const s of core as { Name?: unknown; Status?: { Name?: unknown }; Scenarios?: { Name?: unknown; Status?: { Name?: unknown } }[] }[]) {
      const name = typeof s?.Name === 'string' ? s.Name : ''
      const level = typeof s?.Status?.Name === 'string' ? s.Status.Name : 'None'
      const bad = (Array.isArray(s?.Scenarios) ? s.Scenarios : []).filter((x) => typeof x?.Status?.Name === 'string' && x.Status.Name !== 'None')
      if (name && (level !== 'None' || bad.length)) issues.push({ service: name, scenarios: bad.map((x) => String(x.Name ?? '')).filter(Boolean).slice(0, 4), level: level !== 'None' ? level : String(bad[0]?.Status?.Name ?? 'Limited') })
    }
  }
  return { ok: issues.length === 0, issues, checkedAt: now }
}

let cache: XboxStatus | null = null

/** Xbox Live's status (public, no sign-in), cached for three minutes. */
export async function xboxStatus(force = false): Promise<XboxStatus> {
  if (!force && cache && Date.now() - cache.checkedAt < 180_000) return cache
  const res = await request<unknown>('https://xnotify.xboxlive.com/servicestatusv6/US/en-US', { headers: { Accept: 'application/json' }, timeoutMs: 10_000 })
  cache = parseXboxStatus(res.json)
  return cache
}

import { app } from 'electron'
import fs from 'node:fs'
import type { XboxAuth } from './auth/xboxAuth'
import { request, HttpError } from './http'

/**
 * Development-only: runs read-only Xbox Live requests listed in NEXUS_PROBE_IN (JSON array of
 * { name, url, method?, contract?, body? }) and writes the *shape* of each answer to NEXUS_PROBE_OUT.
 * `{xuid}` in a URL or body is replaced with the signed-in user's XUID. Unpackaged builds only.
 */
export async function devProbe(auth: XboxAuth): Promise<void> {
  if (app.isPackaged) return
  const input = process.env.NEXUS_PROBE_IN
  const output = process.env.NEXUS_PROBE_OUT
  if (!input || !output) return
  const probes = JSON.parse(fs.readFileSync(input, 'utf8')) as { name: string; url: string; method?: 'GET' | 'POST'; contract?: string; body?: unknown; raw?: boolean; keysOnly?: boolean }[]
  const xuid = auth.account().xuid ?? ''
  // {friend}: the first friend who is online (or the first friend), for checks of what friends share.
  let friend = ''
  if (probes.some((p) => p.url.includes('{friend}') || JSON.stringify(p.body ?? '').includes('{friend}'))) {
    const r = await request<{ people?: { xuid: string; presenceState?: string }[] }>('https://peoplehub.xboxlive.com/users/me/people/friends', {
      headers: { Authorization: await auth.webAuthorizationHeader(), 'x-xbl-contract-version': '7', 'Accept-Language': 'en-US' }
    })
    const people = r.json?.people ?? []
    friend = (people.find((p) => p.presenceState === 'Online') ?? people[0])?.xuid ?? ''
  }
  const out: Record<string, unknown> = {}
  for (const p of probes) {
    try {
      const authz = await auth.webAuthorizationHeader()
      const fill = (t: string) => t.replaceAll('{xuid}', xuid).replaceAll('{friend}', friend)
      const res = await request(fill(p.url), {
        method: p.method ?? 'GET',
        headers: { Authorization: authz, 'x-xbl-contract-version': p.contract ?? '1', 'Accept-Language': 'en-US', ...(p.body ? { 'Content-Type': 'application/json' } : {}) },
        body: p.body ? fill(JSON.stringify(p.body)) : undefined
      })
      out[p.name] = { status: res.status, shape: p.raw ? res.json : shape(res.json, 0, p.keysOnly) }
    } catch (e) {
      out[p.name] = e instanceof HttpError ? { status: e.status, body: e.body.slice(0, 300) } : { error: String(e) }
    }
  }
  fs.writeFileSync(output, JSON.stringify(out, null, 1))
  app.quit()
}

// keysOnly: hides every string value (message text, names) except type-like fields and the format of dates.
const TYPE_KEYS = /type$|^folder$|^kind$|^status$/i
function shape(v: unknown, depth: number, keysOnly = false, key = ''): unknown {
  if (depth > 6) return '…'
  if (Array.isArray(v)) return v.length ? [`len ${v.length}`, shape(v[0], depth + 1, keysOnly)] : []
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x, depth + 1, keysOnly, k)]))
  if (typeof v === 'string' && keysOnly) {
    if (/^\d{4}-\d\d-\d\dT/.test(v)) return `iso-date(${v.length})`
    return TYPE_KEYS.test(key) && v.length <= 24 ? `"${v}"` : `str(${v.length})`
  }
  if (typeof v === 'string') {
    if (/^https?:\/\//.test(v)) return `url ${v.slice(0, 70)}`
    return v.length <= 40 && !/\d{8,}/.test(v) ? `"${v}"` : `str(${v.length})`
  }
  return typeof v === 'number' ? (v > 1e7 ? 'num(big)' : v) : v
}

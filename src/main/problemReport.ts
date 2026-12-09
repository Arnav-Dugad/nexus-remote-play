import { redactString } from '../shared/redact'

const REPO = 'https://github.com/Arnav-Dugad/nexus-remote-play'
const MAX_ENCODED = 6500

interface ReportLike {
  app: { version: string; os: string }
  hardware?: { gpus?: { device: string; active: boolean }[]; displays?: { width: number; height: number; refreshHz: number; primary: boolean }[] }
  sessions?: { summary: { resolution: string; resolutionsSeen?: { resolution: string }[]; medianRttMs: number | null; stabilityScore: number | null; lossPct: number | null; codec: string; candidateType: string }; endReason: string; startedAt: number; endedAt: number }[]
  logs?: { level: string; scope: string; message: string }[]
}

/**
 * A pre-filled GitHub issue for a problem report: the user's words, a short summary of the app,
 * PC and last session, and the latest warnings. Everything is redacted; the user reviews it on
 * GitHub before posting. Exported for tests.
 */
export function issueUrl(description: string, report: ReportLike, fileName: string): string {
  const gpu = report.hardware?.gpus?.find((g) => g.active)?.device ?? report.hardware?.gpus?.[0]?.device
  const disp = report.hardware?.displays?.find((d) => d.primary)
  const s = report.sessions?.[0]
  const lines = [
    '**What happened**',
    redactString(description.trim() || '(describe what went wrong)').slice(0, 2000),
    '',
    `**App** ${report.app.version} · Windows ${report.app.os}${gpu ? ` · ${gpu}` : ''}${disp ? ` · ${disp.width}×${disp.height} ${disp.refreshHz} Hz` : ''}`
  ]
  if (s) {
    const res = s.summary.resolutionsSeen?.[0]?.resolution ?? s.summary.resolution
    const mins = Math.round((s.endedAt - s.startedAt) / 60_000)
    lines.push(`**Last session** ${res} · ${s.summary.codec} · ${s.summary.medianRttMs ?? '?'} ms · stability ${s.summary.stabilityScore ?? '?'} · ${s.summary.candidateType} · ${mins} min · ended: ${s.endReason}`)
  }
  const warn = (report.logs ?? []).filter((l) => l.level === 'warn' || l.level === 'error').slice(-8)
  if (warn.length) lines.push('', '**Recent warnings**', ...warn.map((l) => `- \`${l.scope}\` ${redactString(l.message).slice(0, 200)}`))
  lines.push('', `_Full diagnostics: drag \`${fileName}\` (just shown in File Explorer) into this box. It contains no sign-in details, IDs or public IP addresses._`)
  // GitHub rejects new-issue links much past 8 KB, so the limit applies to the encoded text.
  let body = lines.join('\n')
  while (encodeURIComponent(body).length > MAX_ENCODED && body.length > 200) body = `${body.slice(0, Math.floor(body.length * 0.9))}\n…`
  const title = description.trim().split('\n')[0].slice(0, 80) || 'Problem report'
  return `${REPO}/issues/new?title=${encodeURIComponent(redactString(title))}&body=${encodeURIComponent(body)}`
}

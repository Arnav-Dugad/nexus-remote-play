/** Latency Lab: where the time between your input and the picture goes (pure, tested). */
export interface LatencySample {
  rttMs: number | null
  jitterBufferMs: number | null
  decodeMsAvg: number | null
  renderGpuMs: number | null
  receiveToPresentMs: number | null
}

export interface LatencySegment {
  key: 'network' | 'console' | 'buffer' | 'decode' | 'display'
  label: string
  ms: number
  /** Not measured on this PC (the console does not report it). */
  estimate: boolean
}

export interface LatencyBreakdown {
  segments: LatencySegment[]
  total: number
  verdict: string
}

/** Typical console capture + hardware encode at 60 fps; the console does not report its own share. */
export const CONSOLE_ESTIMATE_MS = 8
const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0)
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
}

/**
 * Averages recent stats samples into a breakdown. Network covers the input's trip to the console and
 * the picture's trip back (the measured round trip) plus controller polling; "decode" covers decoding,
 * GPU enhancement and handing the frame to Windows; display is one refresh of the screen.
 */
export function latencyBreakdown(samples: LatencySample[], refreshHz: number, pollMs = 4): LatencyBreakdown | null {
  const rtt = avg(samples.map((s) => s.rttMs))
  if (rtt === null) return null
  const buffer = avg(samples.map((s) => s.jitterBufferMs)) ?? 0
  const r2p = avg(samples.map((s) => s.receiveToPresentMs))
  const decodeOnly = (avg(samples.map((s) => s.decodeMsAvg)) ?? 0) + (avg(samples.map((s) => s.renderGpuMs)) ?? 0)
  // receive→present already includes the jitter buffer; take it out so nothing is counted twice.
  const decode = r2p !== null ? Math.max(decodeOnly, r2p - buffer) : decodeOnly
  const display = 1000 / Math.max(30, Math.min(500, refreshHz || 60))
  const segments: LatencySegment[] = [
    { key: 'network', label: 'Input and network', ms: rtt + pollMs / 2, estimate: false },
    { key: 'console', label: 'Console encode', ms: CONSOLE_ESTIMATE_MS, estimate: true },
    { key: 'buffer', label: 'Smoothing buffer', ms: buffer, estimate: false },
    { key: 'decode', label: 'Decode and draw', ms: decode, estimate: false },
    { key: 'display', label: 'Your display', ms: display, estimate: false }
  ]
  const total = segments.reduce((a, s) => a + s.ms, 0)
  const verdict =
    total < 45 ? 'Feels like playing on the console itself.' : total < 70 ? 'Very responsive: fine for every kind of game.' : total < 110 ? 'Responsive for most games; fast shooters may feel a touch soft.' : 'Noticeable delay: try a wired connection or the Competitive profile.'
  return { segments, total, verdict }
}

import type { ResolutionTier } from '../../../shared/types'

/**
 * "Low start": the Xbox encoder sometimes begins a stream at 720p and never steps up, even on a
 * fast, healthy connection where the same console sends 1080p the next time (seen in real reports:
 * same tier, same network, console reporting 1920x1080, whole session at 1280x720). A fresh session
 * usually gets 1080p, so the stream screen reconnects once when this happens.
 */

export interface LowStartSample {
  t: number
  height: number
  rttMs: number | null
  lossPct: number
}

/** ok: full resolution, or the window has passed (stop watching). wait: keep watching. low: started low on a healthy network. busy: low because the network really is struggling (leave it to the encoder). */
export type LowStartVerdict = 'ok' | 'wait' | 'low' | 'busy'

const WINDOW_MS = 12_000
const NEED_MS = 10_000
const GIVE_UP_MS = 75_000
// Some encoders ramp up over the first seconds; judge only after this long.
const SETTLE_MS = 15_000

/** The height the requested tier should reach, capped by what the console says it renders. */
export function targetHeight(tier: ResolutionTier, serverHeight: number): number {
  if (tier === '720p') return 720
  return serverHeight > 0 ? Math.min(1080, serverHeight) : 1080
}

export function lowStartVerdict(tier: ResolutionTier, serverHeight: number, firstFrameAt: number, samples: LowStartSample[]): LowStartVerdict {
  const target = targetHeight(tier, serverHeight)
  const last = samples[samples.length - 1]
  if (tier === '720p' || !last) return tier === '720p' ? 'ok' : 'wait'
  if (last.height >= target * 0.95) return 'ok'
  if (last.t - firstFrameAt > GIVE_UP_MS) return 'ok'
  if (last.t - firstFrameAt < SETTLE_MS) return 'wait'
  const recent = samples.filter((s) => s.t >= last.t - WINDOW_MS)
  if (recent[0].t > last.t - NEED_MS || recent.some((s) => !s.height || s.height >= target * 0.95)) return 'wait'
  const rtts = recent.map((s) => s.rttMs).filter((x): x is number => x !== null).sort((a, b) => a - b)
  const rtt = rtts.length ? rtts[Math.floor(rtts.length / 2)] : null
  const loss = recent.reduce((n, s) => n + s.lossPct, 0) / recent.length
  return (rtt !== null && rtt > 60) || loss >= 1 ? 'busy' : 'low'
}

// One automatic reconnect per console every ten minutes, so a console that always starts low is
// asked once and then left alone (the stream screen offers a button instead).
const retried = new Map<string, number>()
export function takeLowStartRetry(consoleId: string, now = Date.now()): boolean {
  const at = retried.get(consoleId)
  if (at !== undefined && now - at < 600_000) return false
  retried.set(consoleId, now)
  return true
}
/** The console reached full resolution: a later low start may retry again. */
export const clearLowStartRetry = (consoleId: string) => void retried.delete(consoleId)

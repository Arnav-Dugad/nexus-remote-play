import { describe, expect, it } from 'vitest'
import { clearLowStartRetry, lowStartVerdict, takeLowStartRetry, targetHeight } from '../src/renderer/src/lib/lowStart'

// One sample a second from t0, like the stream's stats ticks.
const run = (seconds: number, height: number, rttMs: number | null = 2, lossPct = 0, t0 = 1000) =>
  Array.from({ length: seconds + 1 }, (_, i) => ({ t: t0 + i * 1000, height, rttMs, lossPct }))

describe('low start (console starts at 720p)', () => {
  it('spots a whole-session 720p start on a healthy link, as in real reports', () => {
    expect(lowStartVerdict('1080p-hq', 1080, 1000, run(5, 720))).toBe('wait')
    expect(lowStartVerdict('1080p-hq', 1080, 1000, run(11, 720))).toBe('wait')
    expect(lowStartVerdict('1080p-hq', 1080, 1000, run(15, 720))).toBe('low')
    expect(lowStartVerdict('1080p', 0, 1000, run(15, 720, null))).toBe('low')
  })
  it('leaves full resolution, a 720p request and a 720p console alone', () => {
    expect(lowStartVerdict('1080p-hq', 1080, 1000, run(11, 1080))).toBe('ok')
    expect(lowStartVerdict('720p', 1080, 1000, run(11, 720))).toBe('ok')
    expect(lowStartVerdict('1080p', 720, 1000, run(11, 720))).toBe('ok')
    expect(targetHeight('1080p-hq', 2160)).toBe(1080)
  })
  it('does not fight a struggling network', () => {
    expect(lowStartVerdict('1080p', 1080, 1000, run(15, 720, 140))).toBe('busy')
    expect(lowStartVerdict('1080p', 1080, 1000, run(15, 720, 10, 3))).toBe('busy')
  })
  it('waits while the encoder is still stepping up, and stops watching after 75 s', () => {
    const climbing = [...run(6, 720), ...run(6, 1080, 2, 0, 8000)].concat(run(6, 720, 2, 0, 15000))
    expect(lowStartVerdict('1080p', 1080, 1000, climbing)).toBe('wait')
    expect(lowStartVerdict('1080p', 1080, 1000, run(80, 720))).toBe('ok')
  })
  it('retries automatically once per console every ten minutes', () => {
    expect(takeLowStartRetry('A', 0)).toBe(true)
    expect(takeLowStartRetry('A', 60_000)).toBe(false)
    expect(takeLowStartRetry('B', 60_000)).toBe(true)
    expect(takeLowStartRetry('A', 700_000)).toBe(true)
    clearLowStartRetry('A')
    expect(takeLowStartRetry('A', 700_001)).toBe(true)
  })
})

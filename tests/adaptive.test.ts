import { describe, expect, it } from 'vitest'
import { AdaptiveEngine, type AdaptiveConfig } from '../src/engine/adaptive/adaptiveEngine'
import { percentile, Rolling } from '../src/engine/stats/rolling'
import { stabilityScore, StatsCollector, type StatEntry } from '../src/engine/stats/statsCollector'
import type { StreamStatsSnapshot } from '../src/shared/types'

/** Deterministic PRNG so the simulated network is repeatable. */
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

interface NetProfile {
  rtt: number
  jitter: number
  loss: number
  kbps: number
  decodeMs?: number
  gpuMs?: number | null
  pacingStd?: number
  freezeAt?: number[]
}

function snapshot(t: number, p: NetProfile, r: () => number, freezes: number): StreamStatsSnapshot {
  const j = p.jitter * (0.5 + r())
  const lossSample = p.loss > 0 ? Math.max(0, p.loss * (0.4 + r() * 1.2)) : 0
  return {
    t,
    connected: true,
    codec: 'H264 Main',
    width: 1920,
    height: 1080,
    fps: 60,
    bitrateKbps: p.kbps * (0.95 + r() * 0.1),
    rttMs: p.rtt + (r() - 0.5) * p.jitter,
    jitterMs: j,
    packetLossPct: lossSample,
    packetsLost: 0,
    packetsReceived: 0,
    framesDecoded: t,
    framesDropped: 0,
    framesDroppedPct: 0,
    freezeCount: freezes,
    nackCount: 0,
    pliCount: 0,
    decodeMsAvg: p.decodeMs ?? 2,
    jitterBufferMs: 10,
    jitterBufferTargetMs: null,
    processingDelayMs: 5,
    interFrameStdMs: p.pacingStd ?? 1.5,
    availableIncomingKbps: null,
    audioConcealedPct: 0,
    audioJitterBufferMs: 20,
    candidateType: 'srflx',
    remoteCandidateType: 'host',
    protocol: 'udp',
    localAddress: '',
    remoteAddress: '',
    relayed: false,
    ipv6: false,
    decoderImplementation: 'D3D11VideoDecoder',
    powerEfficientDecoder: true,
    receiveToPresentMs: 20,
    receiveToPresentP95Ms: 30,
    renderGpuMs: p.gpuMs === undefined ? 0.6 : p.gpuMs,
    displayFps: 60
  }
}

const baseCfg: AdaptiveConfig = {
  adaptiveJitter: true,
  baseJitterTargetMs: null,
  jitterCeilingMs: 80,
  conservative: false,
  autoKeyframe: true,
  enhanced: true,
  connectionType: 'ethernet',
  displayHz: 165,
  resolution: '1080p'
}

function run(engine: AdaptiveEngine, phases: { seconds: number; net: NetProfile }[], seed = 1) {
  const r = rng(seed)
  const conditions: string[] = []
  const actions: string[] = []
  let t = 0
  let freezes = 0
  for (const ph of phases) {
    for (let i = 0; i < ph.seconds; i++) {
      t += 1000
      if (ph.net.freezeAt?.includes(i)) freezes++
      const res = engine.evaluate(snapshot(t, ph.net, r, freezes), t)
      conditions.push(res.condition)
      for (const d of res.decisions) actions.push(d.action)
    }
  }
  return { conditions, actions, engine }
}

const transitions = (c: string[]) => c.filter((v, i) => i > 0 && v !== c[i - 1]).length

describe('NEXUS Adaptive: simulated network conditions', () => {
  for (const rtt of [5, 30, 60, 100, 150, 200]) {
    it(`stays healthy on a clean ${rtt} ms link and never raises the jitter target`, () => {
      const { conditions, actions } = run(new AdaptiveEngine(baseCfg), [{ seconds: 120, net: { rtt, jitter: 1.5, loss: 0, kbps: 20000 } }])
      expect(conditions.every((c) => c === 'healthy')).toBe(true)
      expect(actions.filter((a) => a === 'jitter-buffer-up')).toHaveLength(0)
    })
  }

  it('tolerates 0.1% loss without reacting', () => {
    const { conditions } = run(new AdaptiveEngine(baseCfg), [{ seconds: 90, net: { rtt: 150, jitter: 2, loss: 0.1, kbps: 20000 } }])
    expect(conditions.filter((c) => c !== 'healthy')).toHaveLength(0)
  })

  for (const loss of [3, 5]) {
    it(`detects sustained ${loss}% loss, raises the jitter buffer and eventually suggests a lower tier`, () => {
      const { conditions, actions } = run(new AdaptiveEngine(baseCfg), [{ seconds: 60, net: { rtt: 150, jitter: 4, loss, kbps: 15000 } }])
      expect(conditions).toContain('sustained-loss')
      expect(actions).toContain('jitter-buffer-up')
      expect(actions).toContain('suggest-tier')
    })
  }

  it('1% loss is treated as loss on a normal profile but tolerated on the conservative long-distance profile', () => {
    const normal = run(new AdaptiveEngine(baseCfg), [{ seconds: 40, net: { rtt: 150, jitter: 2, loss: 1.6, kbps: 18000 } }])
    expect(normal.conditions).toContain('sustained-loss')
    const conservative = run(new AdaptiveEngine({ ...baseCfg, conservative: true }), [{ seconds: 40, net: { rtt: 150, jitter: 2, loss: 1.6, kbps: 18000 } }])
    expect(conservative.conditions.every((c) => c === 'healthy')).toBe(true)
  })

  it('adapts the jitter buffer to variable jitter and lowers it again after a stable period', () => {
    const e = new AdaptiveEngine(baseCfg)
    run(e, [{ seconds: 20, net: { rtt: 150, jitter: 14, loss: 0, kbps: 20000 } }])
    const raised = e.currentJitterTarget
    expect(raised).toBeGreaterThan(10)
    expect(raised).toBeLessThanOrEqual(80)
    run(e, [{ seconds: 120, net: { rtt: 150, jitter: 1, loss: 0, kbps: 20000 } }])
    expect(e.currentJitterTarget).toBeLessThan(raised)
  })

  it('never exceeds the configured jitter ceiling', () => {
    const e = new AdaptiveEngine({ ...baseCfg, jitterCeilingMs: 40 })
    run(e, [{ seconds: 60, net: { rtt: 200, jitter: 60, loss: 2, kbps: 8000 } }])
    expect(e.currentJitterTarget).toBeLessThanOrEqual(40)
  })

  it('does not touch the jitter buffer when adaptation is disabled (Competitive)', () => {
    const e = new AdaptiveEngine({ ...baseCfg, adaptiveJitter: false, baseJitterTargetMs: 0, jitterCeilingMs: 0 })
    const { actions } = run(e, [{ seconds: 60, net: { rtt: 60, jitter: 20, loss: 0, kbps: 20000 } }])
    expect(actions).not.toContain('jitter-buffer-up')
    expect(e.currentJitterTarget).toBe(0)
  })

  it('detects a sudden latency spike', () => {
    const { conditions } = run(new AdaptiveEngine(baseCfg), [
      { seconds: 30, net: { rtt: 60, jitter: 1, loss: 0, kbps: 20000 } },
      { seconds: 15, net: { rtt: 180, jitter: 3, loss: 0, kbps: 20000 } }
    ])
    expect(conditions.slice(30)).toContain('latency-spike')
  })

  it('detects a sudden bandwidth reduction', () => {
    const { conditions } = run(new AdaptiveEngine(baseCfg), [
      { seconds: 30, net: { rtt: 60, jitter: 1, loss: 0, kbps: 20000 } },
      { seconds: 15, net: { rtt: 85, jitter: 2, loss: 0.6, kbps: 6000 } }
    ])
    expect(conditions.slice(30)).toContain('bandwidth-congestion')
  })

  it('identifies Wi-Fi interference only on Wi-Fi links', () => {
    const net = { rtt: 30, jitter: 14, loss: 0, kbps: 20000 }
    const wifi = run(new AdaptiveEngine({ ...baseCfg, connectionType: 'wifi' }), [{ seconds: 30, net }], 7)
    expect(wifi.conditions).toContain('wifi-interference')
    const eth = run(new AdaptiveEngine(baseCfg), [{ seconds: 30, net }], 7)
    expect(eth.conditions).not.toContain('wifi-interference')
  })

  it('steps enhancement down under GPU overload', () => {
    const { actions, conditions } = run(new AdaptiveEngine(baseCfg), [{ seconds: 30, net: { rtt: 30, jitter: 1, loss: 0, kbps: 20000, gpuMs: 5 } }])
    expect(conditions).toContain('gpu-overload')
    expect(actions).toContain('reduce-enhancement')
  })

  it('flags decoder overload and recommends a lower tier', () => {
    const { conditions, actions } = run(new AdaptiveEngine(baseCfg), [{ seconds: 30, net: { rtt: 30, jitter: 1, loss: 0, kbps: 20000, decodeMs: 15 } }])
    expect(conditions).toContain('decoder-overload')
    expect(actions).toContain('suggest-tier')
  })

  it('requests a keyframe after a freeze (temporary disconnection)', () => {
    const { actions } = run(new AdaptiveEngine(baseCfg), [{ seconds: 10, net: { rtt: 60, jitter: 1, loss: 0, kbps: 20000, freezeAt: [5] } }])
    expect(actions).toContain('keyframe')
  })

  it('hysteresis prevents oscillation on a flapping link', () => {
    const phases = []
    for (let i = 0; i < 20; i++) {
      phases.push({ seconds: 2, net: { rtt: 60, jitter: 1, loss: 0, kbps: 20000 } })
      phases.push({ seconds: 2, net: { rtt: 60, jitter: 1, loss: 4, kbps: 20000 } })
    }
    const { conditions, actions } = run(new AdaptiveEngine(baseCfg), phases)
    expect(transitions(conditions)).toBeLessThanOrEqual(4)
    expect(actions.filter((a) => a.startsWith('jitter-buffer')).length).toBeLessThanOrEqual(6)
  })
})

describe('rolling statistics', () => {
  it('computes percentiles with interpolation', () => {
    expect(percentile([1, 2, 3, 4, 5], 50)).toBe(3)
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5)
    expect(percentile([], 50)).toBeNull()
    const r = new Rolling(3)
    ;[1, 2, 3, 4, NaN, null].forEach((v) => r.push(v as number))
    expect(r.values()).toEqual([2, 3, 4])
    expect(r.mean()).toBe(3)
  })

  it('stability score rewards clean links and penalises loss', () => {
    expect(stabilityScore({ jitterP95: 2, lossPct: 0, droppedPct: 0, rttStd: 1, freezesPerMin: 0 })).toBe(100)
    expect(stabilityScore({ jitterP95: 30, lossPct: 3, droppedPct: 2, rttStd: 10, freezesPerMin: 1 })).toBeLessThan(40)
  })
})

describe('stats collector', () => {
  const entries = (k: number): StatEntry[] => [
    { id: 'T', type: 'transport', selectedCandidatePairId: 'CP' },
    { id: 'CP', type: 'candidate-pair', localCandidateId: 'L', remoteCandidateId: 'R', currentRoundTripTime: 0.142, availableIncomingBitrate: 25e6, state: 'succeeded', nominated: true },
    { id: 'L', type: 'local-candidate', candidateType: 'srflx', protocol: 'udp', address: '192.168.1.5' },
    { id: 'R', type: 'remote-candidate', candidateType: 'host', address: '203.0.113.9' },
    { id: 'C', type: 'codec', mimeType: 'video/H264', sdpFmtpLine: 'profile-level-id=4d0028' },
    {
      id: 'V',
      type: 'inbound-rtp',
      kind: 'video',
      codecId: 'C',
      bytesReceived: k * 2_500_000,
      packetsReceived: k * 2000,
      packetsLost: k * 20,
      framesDecoded: k * 60,
      framesDropped: k,
      totalDecodeTime: k * 60 * 0.0021,
      jitter: 0.004,
      jitterBufferDelay: k * 60 * 0.012,
      jitterBufferEmittedCount: k * 60,
      totalProcessingDelay: k * 60 * 0.018,
      totalInterFrameDelay: k * 60 * (1 / 60),
      totalSquaredInterFrameDelay: k * 60 * (1 / 60) ** 2,
      frameWidth: 1920,
      frameHeight: 1080,
      freezeCount: 0,
      decoderImplementation: 'D3D11VideoDecoder',
      powerEfficientDecoder: true
    },
    { id: 'A', type: 'inbound-rtp', kind: 'audio', concealedSamples: k * 480, totalSamplesReceived: k * 48000, jitterBufferDelay: k * 50 * 0.03, jitterBufferEmittedCount: k * 50 }
  ]

  it('derives per-interval metrics from cumulative counters', () => {
    const c = new StatsCollector()
    c.compute(entries(1), 1000)
    const s = c.compute(entries(2), 2000)
    expect(s.fps).toBeCloseTo(60)
    expect(s.bitrateKbps).toBeCloseTo(20000)
    expect(s.rttMs).toBeCloseTo(142)
    expect(s.jitterMs).toBeCloseTo(4)
    expect(s.packetLossPct).toBeCloseTo((20 / 2020) * 100, 3)
    expect(s.decodeMsAvg).toBeCloseTo(2.1)
    expect(s.jitterBufferMs).toBeCloseTo(12)
    expect(s.processingDelayMs).toBeCloseTo(18)
    expect(s.interFrameStdMs).toBeCloseTo(0, 3)
    expect(s.framesDroppedPct).toBeCloseTo((1 / 61) * 100, 3)
    expect(s.audioConcealedPct).toBeCloseTo(1)
    expect(s.codec).toBe('H264 Main L4')
    expect(s.candidateType).toBe('srflx')
    expect(s.relayed).toBe(false)
    expect(s.availableIncomingKbps).toBe(25000)
    expect(s.powerEfficientDecoder).toBe(true)
  })

  it('reports relayed connections and handles counter resets', () => {
    const c = new StatsCollector()
    const e = entries(3)
    ;(e[2] as Record<string, unknown>).candidateType = 'relay'
    c.compute(e, 1000)
    const s = c.compute(entries(1), 2000) // counters went backwards (new peer connection)
    expect(s.fps).toBe(0)
    expect(s.bitrateKbps).toBe(0)
  })
})

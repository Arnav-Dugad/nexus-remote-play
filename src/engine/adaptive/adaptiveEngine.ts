import type { AdaptiveCondition, AdaptiveDecision, ResolutionTier, StreamStatsSnapshot } from '../../shared/types'
import { Rolling } from '../stats/rolling'

export interface AdaptiveConfig {
  adaptiveJitter: boolean
  /** Lower bound for the jitter buffer target (ms). null = WebRTC default adaptive behaviour. */
  baseJitterTargetMs: number | null
  jitterCeilingMs: number
  conservative: boolean
  autoKeyframe: boolean
  enhanced: boolean
  connectionType: 'wifi' | 'ethernet' | 'unknown'
  displayHz: number
  resolution: ResolutionTier
}

export interface AdaptiveCommands {
  /** New jitter buffer target in ms (undefined = unchanged). */
  jitterTargetMs?: number
  requestKeyframe?: boolean
  /** 2 = full enhancement, 1 = light (bilinear + sharpen only), 0 = direct presentation. */
  enhancementLevel?: 0 | 1 | 2
  /** Recommend reconnecting at a lower tier. Never applied silently: resolution changes need a new session. */
  suggestTier?: ResolutionTier
}

export interface AdaptiveResult {
  condition: AdaptiveCondition
  commands: AdaptiveCommands
  decisions: AdaptiveDecision[]
}

const LABEL: Record<AdaptiveCondition, string> = {
  healthy: 'Stream healthy',
  'bandwidth-congestion': 'Bandwidth congestion',
  'latency-spike': 'Latency spike',
  'sustained-loss': 'Sustained packet loss',
  'wifi-interference': 'Wi-Fi interference',
  'decoder-overload': 'Decoder overload',
  'gpu-overload': 'GPU processing overload',
  'unstable-pacing': 'Unstable frame pacing'
}

export const conditionLabel = (c: AdaptiveCondition) => LABEL[c]

/**
 * NEXUS Adaptive: a deterministic controller fed by measured WebRTC statistics.
 *
 * - Classifies each 1 s sample into a condition, then requires the condition to persist for several
 *   samples before acting (hysteresis) and enforces per-action cooldowns, so quality never oscillates.
 * - Only changes things the client genuinely controls: the jitter buffer target, keyframe requests
 *   and the enhancement pipeline. Bitrate is controlled by the console's encoder (which reacts to
 *   WebRTC congestion feedback); resolution changes are surfaced as recommendations.
 */
export class AdaptiveEngine {
  private rtt = new Rolling(30)
  private rttShort = new Rolling(5)
  private jitter = new Rolling(10)
  private loss = new Rolling(10)
  private bitrate = new Rolling(30)
  private gpu = new Rolling(10)
  private pacing = new Rolling(10)
  private decode = new Rolling(10)
  private dropped = new Rolling(10)
  private condition: AdaptiveCondition = 'healthy'
  private candidate: AdaptiveCondition = 'healthy'
  private candidateCount = 0
  private healthyStreak = 0
  private conditionSince = 0
  private lastAction = new Map<string, number>()
  private jitterTarget: number
  private enhancement: 0 | 1 | 2
  private lastFreeze = -1
  private suggested = false

  constructor(private cfg: AdaptiveConfig) {
    this.jitterTarget = cfg.baseJitterTargetMs ?? 0
    this.enhancement = cfg.enhanced ? 2 : 0
  }

  get currentCondition(): AdaptiveCondition {
    return this.condition
  }

  get currentJitterTarget(): number {
    return this.jitterTarget
  }

  updateConfig(cfg: Partial<AdaptiveConfig>): void {
    this.cfg = { ...this.cfg, ...cfg }
    if (cfg.enhanced !== undefined) this.enhancement = cfg.enhanced ? 2 : 0
    if (cfg.baseJitterTargetMs !== undefined) this.jitterTarget = Math.max(this.jitterTarget, cfg.baseJitterTargetMs ?? 0)
  }

  private get enterCount() {
    return this.cfg.conservative ? 5 : 3
  }
  private get exitCount() {
    return this.cfg.conservative ? 15 : 8
  }
  private get cooldownMs() {
    return this.cfg.conservative ? 20000 : 8000
  }

  private canAct(key: string, now: number, cooldown = this.cooldownMs): boolean {
    const last = this.lastAction.get(key) ?? -Infinity
    if (now - last < cooldown) return false
    this.lastAction.set(key, now)
    return true
  }

  /** Classifies one sample. Exposed for tests. */
  classify(s: StreamStatsSnapshot): AdaptiveCondition {
    const expectedFps = s.fps > 0 ? Math.max(30, Math.min(60, Math.round(s.fps / 30) * 30)) : 60
    const frameBudget = 1000 / expectedFps
    const displayBudget = 1000 / Math.max(30, this.cfg.displayHz)
    const lossThresh = this.cfg.conservative ? 2 : 1
    const rttBase = this.rtt.percentile(10)
    const rttNow = this.rttShort.mean()
    const jitterP95 = this.jitter.percentile(95)
    const lossMean = this.loss.mean() ?? 0
    const networkCalm = lossMean < 0.3 && (jitterP95 ?? 0) < 6

    if ((this.decode.mean() ?? 0) > frameBudget * 0.8 || ((this.dropped.mean() ?? 0) > 2 && networkCalm && (this.decode.mean() ?? 0) > frameBudget * 0.5))
      return 'decoder-overload'
    if (this.cfg.enhanced && this.enhancement > 0 && (this.gpu.mean() ?? 0) > displayBudget * 0.6) return 'gpu-overload'
    if (lossMean > lossThresh) return 'sustained-loss'
    if (rttBase !== null && rttNow !== null && this.rtt.length >= 10 && rttNow > rttBase * 1.5 + (this.cfg.conservative ? 25 : 15)) return 'latency-spike'
    const bMed = this.bitrate.percentile(50)
    if (bMed !== null && this.bitrate.length >= 10 && s.bitrateKbps < bMed * 0.6 && (lossMean > 0.3 || (rttNow ?? 0) > (rttBase ?? 0) * 1.25)) return 'bandwidth-congestion'
    if (this.cfg.connectionType === 'wifi' && (jitterP95 ?? 0) > (this.cfg.conservative ? 12 : 8) && (this.rtt.stddev() ?? 0) > 3) return 'wifi-interference'
    if ((this.pacing.mean() ?? 0) > Math.max(6, frameBudget * 0.4) && networkCalm) return 'unstable-pacing'
    return 'healthy'
  }

  evaluate(s: StreamStatsSnapshot, now = s.t): AdaptiveResult {
    this.rtt.push(s.rttMs)
    this.rttShort.push(s.rttMs)
    this.jitter.push(s.jitterMs)
    this.loss.push(s.packetLossPct)
    if (s.bitrateKbps > 0) this.bitrate.push(s.bitrateKbps)
    this.gpu.push(s.renderGpuMs)
    this.pacing.push(s.interFrameStdMs)
    this.decode.push(s.decodeMsAvg)
    this.dropped.push(s.framesDroppedPct)

    const decisions: AdaptiveDecision[] = []
    const commands: AdaptiveCommands = {}
    const raw = this.classify(s)

    // Hysteresis on condition transitions.
    if (raw === this.candidate) this.candidateCount++
    else {
      this.candidate = raw
      this.candidateCount = 1
    }
    this.healthyStreak = raw === 'healthy' ? this.healthyStreak + 1 : 0
    const prev = this.condition
    if (raw !== 'healthy' && raw !== this.condition && this.candidateCount >= this.enterCount) {
      this.condition = raw
      this.conditionSince = now
    } else if (this.condition !== 'healthy' && this.healthyStreak >= this.exitCount) {
      this.condition = 'healthy'
      this.conditionSince = now
    }
    if (prev !== this.condition) {
      decisions.push({
        t: now,
        condition: this.condition,
        action: this.condition === 'healthy' ? 'recovered' : 'detected',
        explanation: this.condition === 'healthy' ? `Conditions stable again after ${conditionLabel(prev).toLowerCase()}.` : this.describe(this.condition, s)
      })
    }

    // 1) Keyframe recovery after a freeze (fast path, short cooldown).
    if (this.cfg.autoKeyframe && this.lastFreeze >= 0 && s.freezeCount > this.lastFreeze && this.canAct('keyframe', now, 3000)) {
      commands.requestKeyframe = true
      decisions.push({ t: now, condition: this.condition, action: 'keyframe', explanation: 'The picture froze, most likely after lost packets. Requested a fresh keyframe from the console to recover immediately.' })
    }
    this.lastFreeze = s.freezeCount

    // 2) Jitter buffer target.
    if (this.cfg.adaptiveJitter && this.cfg.jitterCeilingMs > 0) {
      const base = this.cfg.baseJitterTargetMs ?? 0
      const jP95 = this.jitter.percentile(95) ?? 0
      const stressed = ['latency-spike', 'wifi-interference', 'sustained-loss', 'bandwidth-congestion'].includes(this.condition)
      // Never add buffering on a calm link: below ~4 ms of jitter WebRTC's own minimal buffering is enough.
      const needed = stressed || jP95 > 4
      const desired = needed ? Math.round(Math.min(this.cfg.jitterCeilingMs, Math.max(base, jP95 * 2.5 + (stressed ? 10 : 0)))) : base
      if (desired > this.jitterTarget + 4 && this.canAct('jitter-up', now, this.cfg.conservative ? 5000 : 3000)) {
        const from = this.jitterTarget
        this.jitterTarget = desired
        commands.jitterTargetMs = desired
        decisions.push({
          t: now,
          condition: this.condition,
          action: 'jitter-buffer-up',
          explanation: `Network jitter (95th percentile ${jP95.toFixed(1)} ms) risked stutter. Raised the jitter buffer target from ${from} ms to ${desired} ms; this adds up to ${desired - from} ms of delay in exchange for smooth playback.`
        })
      } else if (this.condition === 'healthy' && this.healthyStreak >= 30 && this.jitterTarget > Math.max(base, desired) && this.canAct('jitter-down', now, 10000)) {
        const from = this.jitterTarget
        this.jitterTarget = Math.max(base, desired, this.jitterTarget - 5)
        commands.jitterTargetMs = this.jitterTarget
        decisions.push({
          t: now,
          condition: this.condition,
          action: 'jitter-buffer-down',
          explanation: `The connection has been stable for ${this.healthyStreak} s. Lowered the jitter buffer target from ${from} ms to ${this.jitterTarget} ms to reduce latency.`
        })
      }
    }

    // 3) GPU overload: step the enhancement pipeline down.
    if (this.condition === 'gpu-overload' && this.enhancement > 0 && this.canAct('enhancement', now)) {
      this.enhancement = (this.enhancement - 1) as 0 | 1
      commands.enhancementLevel = this.enhancement
      const gpu = this.gpu.mean() ?? 0
      decisions.push({
        t: now,
        condition: this.condition,
        action: 'reduce-enhancement',
        explanation: `Image enhancement used ${gpu.toFixed(2)} ms of GPU time per frame, more than the ${(600 / this.cfg.displayHz).toFixed(1)} ms budget at ${this.cfg.displayHz} Hz. ${this.enhancement === 1 ? 'Switched to light enhancement (bilinear scaling plus sharpening).' : 'Switched to direct presentation with no extra GPU pass.'}`
      })
    }

    // 4) Resolution recommendations (never applied silently).
    const sustainedMs = now - this.conditionSince
    if (!this.suggested && this.cfg.resolution !== '720p') {
      const tier: ResolutionTier = this.cfg.resolution === '1080p-hq' ? '1080p' : '720p'
      if (this.condition === 'decoder-overload' && sustainedMs > 10000 && this.canAct('suggest', now, 60000)) {
        this.suggested = true
        commands.suggestTier = tier
        decisions.push({ t: now, condition: this.condition, action: 'suggest-tier', explanation: `Video decoding is taking ${(this.decode.mean() ?? 0).toFixed(1)} ms per frame and frames are being dropped. Reconnecting at ${tier} would reduce decoder load.` })
      } else if ((this.condition === 'bandwidth-congestion' || this.condition === 'sustained-loss') && sustainedMs > 20000 && this.canAct('suggest', now, 60000)) {
        this.suggested = true
        commands.suggestTier = tier
        decisions.push({
          t: now,
          condition: this.condition,
          action: 'suggest-tier',
          explanation: `${conditionLabel(this.condition)} has lasted ${Math.round(sustainedMs / 1000)} s. The console is already lowering its bitrate; reconnecting at ${tier} would give a cleaner picture at the available bandwidth.`
        })
      }
    }

    return { condition: this.condition, commands, decisions }
  }

  private describe(c: AdaptiveCondition, s: StreamStatsSnapshot): string {
    const f = (v: number | null, d = 0) => (v === null ? '—' : v.toFixed(d))
    switch (c) {
      case 'latency-spike':
        return `Round-trip time jumped to ${f(this.rttShort.mean())} ms from a baseline of ${f(this.rtt.percentile(10))} ms. This usually means congestion or a routing change between you and the console.`
      case 'sustained-loss':
        return `${f(this.loss.mean(), 1)}% of video packets are being lost. Retransmission and keyframe recovery are active.`
      case 'bandwidth-congestion':
        return `Received bitrate fell to ${f(s.bitrateKbps)} kbps (typical ${f(this.bitrate.percentile(50))} kbps) while latency or loss rose. The link appears congested.`
      case 'wifi-interference':
        return `Jitter on Wi-Fi reached ${f(this.jitter.percentile(95), 1)} ms (95th percentile). A 5 GHz/6 GHz band or Ethernet would steady the stream.`
      case 'decoder-overload':
        return `The video decoder needs ${f(this.decode.mean(), 1)} ms per frame. Check that hardware decoding is active and the dedicated GPU is in use.`
      case 'gpu-overload':
        return `Image enhancement is taking ${f(this.gpu.mean(), 2)} ms of GPU time per frame.`
      case 'unstable-pacing':
        return `Frame arrival is uneven (σ ${f(this.pacing.mean(), 1)} ms) even though the network is calm. The console may be dropping frames or the game is running below 60 fps.`
      default:
        return 'Stream healthy.'
    }
  }
}

import type { StreamStatsSnapshot } from '../../shared/types'
import { describeH264Profile } from '../protocol/sdp'

/** Minimal shape of the RTCStats entries we read (keeps this module testable with plain objects). */
export type StatEntry = Record<string, unknown> & { id: string; type: string }

interface Counters {
  t: number
  bytes: number
  packetsReceived: number
  packetsLost: number
  framesDecoded: number
  framesDropped: number
  totalDecodeTime: number
  jbDelay: number
  jbEmitted: number
  jbTarget: number
  procDelay: number
  ifd: number
  ifd2: number
  audioConcealed: number
  audioSamples: number
  audioJbDelay: number
  audioJbEmitted: number
}

const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const s = (v: unknown): string => (typeof v === 'string' ? v : '')

export interface FrameTimingSource {
  receiveToPresent(): { median: number | null; p95: number | null }
  renderGpuMs(): number | null
  displayFps(): number
}

/**
 * Converts successive RTCStatsReports into StreamStatsSnapshots using deltas over the sampling
 * interval. All values come from WebRTC counters; nothing is estimated or synthesized.
 */
export class StatsCollector {
  private prev: Counters | null = null

  reset(): void {
    this.prev = null
  }

  compute(entries: Iterable<StatEntry>, now: number, frames?: FrameTimingSource): StreamStatsSnapshot {
    const byId = new Map<string, StatEntry>()
    let video: StatEntry | undefined
    let audio: StatEntry | undefined
    let transport: StatEntry | undefined
    let fallbackPair: StatEntry | undefined
    for (const e of entries) {
      byId.set(e.id, e)
      if (e.type === 'inbound-rtp' && e.kind === 'video') video = e
      else if (e.type === 'inbound-rtp' && e.kind === 'audio') audio = e
      else if (e.type === 'transport') transport = e
      else if (e.type === 'candidate-pair' && (e.nominated || e.selected) && e.state === 'succeeded') fallbackPair = e
    }
    const pair = (transport && byId.get(s(transport.selectedCandidatePairId))) || fallbackPair
    const local = pair ? byId.get(s(pair.localCandidateId)) : undefined
    const remote = pair ? byId.get(s(pair.remoteCandidateId)) : undefined
    const codec = video ? byId.get(s(video.codecId)) : undefined

    const cur: Counters = {
      t: now,
      bytes: n(video?.bytesReceived),
      packetsReceived: n(video?.packetsReceived),
      packetsLost: n(video?.packetsLost),
      framesDecoded: n(video?.framesDecoded),
      framesDropped: n(video?.framesDropped),
      totalDecodeTime: n(video?.totalDecodeTime),
      jbDelay: n(video?.jitterBufferDelay),
      jbEmitted: n(video?.jitterBufferEmittedCount),
      jbTarget: n(video?.jitterBufferTargetDelay),
      procDelay: n(video?.totalProcessingDelay),
      ifd: n(video?.totalInterFrameDelay),
      ifd2: n(video?.totalSquaredInterFrameDelay),
      audioConcealed: n(audio?.concealedSamples),
      audioSamples: n(audio?.totalSamplesReceived),
      audioJbDelay: n(audio?.jitterBufferDelay),
      audioJbEmitted: n(audio?.jitterBufferEmittedCount)
    }
    const p = this.prev && this.prev.t < now && cur.framesDecoded >= this.prev.framesDecoded ? this.prev : null
    this.prev = cur

    const dt = p ? (now - p.t) / 1000 : 0
    const d = (k: keyof Counters) => (p ? cur[k] - p[k] : 0)
    const dFrames = d('framesDecoded')
    const dEmitted = d('jbEmitted')
    const dRecv = d('packetsReceived')
    const dLost = Math.max(0, d('packetsLost'))
    const dDropped = Math.max(0, d('framesDropped'))
    const dAudioSamples = d('audioSamples')
    const dAudioEmitted = d('audioJbEmitted')

    // Inter-frame delay standard deviation over the interval: sqrt(E[x^2] - E[x]^2)
    let interFrameStdMs: number | null = null
    if (p && dFrames > 1) {
      const mean = d('ifd') / dFrames
      const meanSq = d('ifd2') / dFrames
      interFrameStdMs = Math.sqrt(Math.max(0, meanSq - mean * mean)) * 1000
    }

    const mime = s(codec?.mimeType).replace(/^video\//i, '')
    const prof = /profile-level-id=([0-9a-f]{6})/i.exec(s(codec?.sdpFmtpLine))?.[1]
    // The receive-side fmtp carries the level *we* accept, not the stream's level, so show the profile only.
    const codecName = mime ? (prof ? `${mime} ${describeH264Profile(prof).replace(/ L[\d.]+$/, '')}` : mime) : '—'
    const localType = s(local?.candidateType)
    const remoteType = s(remote?.candidateType)
    const remoteAddr = s(remote?.address ?? remote?.ip)
    const ft = frames?.receiveToPresent()

    return {
      t: now,
      connected: !!pair,
      codec: codecName,
      width: n(video?.frameWidth),
      height: n(video?.frameHeight),
      fps: dt > 0 ? dFrames / dt : n(video?.framesPerSecond),
      bitrateKbps: dt > 0 ? (d('bytes') * 8) / 1000 / dt : 0,
      rttMs: pair && typeof pair.currentRoundTripTime === 'number' ? (pair.currentRoundTripTime as number) * 1000 : null,
      jitterMs: typeof video?.jitter === 'number' ? (video.jitter as number) * 1000 : null,
      packetLossPct: dRecv + dLost > 0 ? (dLost / (dRecv + dLost)) * 100 : 0,
      packetsLost: cur.packetsLost,
      packetsReceived: cur.packetsReceived,
      framesDecoded: cur.framesDecoded,
      framesDropped: cur.framesDropped,
      framesDroppedPct: dFrames + dDropped > 0 ? (dDropped / (dFrames + dDropped)) * 100 : 0,
      freezeCount: n(video?.freezeCount),
      nackCount: n(video?.nackCount),
      pliCount: n(video?.pliCount),
      decodeMsAvg: dFrames > 0 ? (d('totalDecodeTime') / dFrames) * 1000 : null,
      jitterBufferMs: dEmitted > 0 ? (d('jbDelay') / dEmitted) * 1000 : null,
      jitterBufferTargetMs: dEmitted > 0 && cur.jbTarget > 0 ? (d('jbTarget') / dEmitted) * 1000 : null,
      processingDelayMs: dFrames > 0 ? (d('procDelay') / dFrames) * 1000 : null,
      interFrameStdMs,
      availableIncomingKbps: typeof pair?.availableIncomingBitrate === 'number' ? (pair.availableIncomingBitrate as number) / 1000 : null,
      audioConcealedPct: dAudioSamples > 0 ? (Math.max(0, d('audioConcealed')) / dAudioSamples) * 100 : 0,
      audioJitterBufferMs: dAudioEmitted > 0 ? (d('audioJbDelay') / dAudioEmitted) * 1000 : null,
      candidateType: localType || '—',
      remoteCandidateType: remoteType || '—',
      protocol: s(local?.protocol) || '—',
      localAddress: s(local?.address ?? local?.ip),
      remoteAddress: remoteAddr,
      relayed: localType === 'relay' || remoteType === 'relay',
      ipv6: remoteAddr.includes(':'),
      decoderImplementation: s(video?.decoderImplementation) || '—',
      powerEfficientDecoder: typeof video?.powerEfficientDecoder === 'boolean' ? (video.powerEfficientDecoder as boolean) : null,
      receiveToPresentMs: ft?.median ?? null,
      receiveToPresentP95Ms: ft?.p95 ?? null,
      renderGpuMs: frames?.renderGpuMs() ?? null,
      displayFps: frames?.displayFps() ?? 0
    }
  }
}

/**
 * Connection stability score 0-100 from measured jitter, loss, dropped frames, RTT variance and
 * freezes. A presentation aid only: the underlying metrics are always shown alongside it.
 */
export function stabilityScore(x: { jitterP95: number | null; lossPct: number; droppedPct: number; rttStd: number | null; freezesPerMin: number }): number {
  let score = 100
  score -= Math.min(30, Math.max(0, (x.jitterP95 ?? 0) - 5) * 1.2)
  score -= Math.min(30, x.lossPct * 12)
  score -= Math.min(20, x.droppedPct * 8)
  score -= Math.min(10, Math.max(0, (x.rttStd ?? 0) - 3) * 0.8)
  score -= Math.min(10, x.freezesPerMin * 5)
  return Math.max(0, Math.round(score))
}

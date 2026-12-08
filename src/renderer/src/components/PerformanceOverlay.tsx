import { useEffect, useRef, useState } from 'react'
import type { StreamSession } from '../../../engine/streamSession'
import type { OverlayLevel, StreamStatsSnapshot } from '../../../shared/types'
import { Sparkline } from './Charts'
import { fmt } from './ui'

interface History {
  rtt: number[]
  jb: number[]
  kbps: number[]
}

/**
 * In-stream performance overlay. Values come straight from WebRTC statistics, frame callbacks and
 * GPU timestamp queries. "Client pipeline" is receive -> expected display time measured per frame;
 * true input-to-photon latency cannot be measured from inside the client and is not shown.
 */
/** One label/value line of the overlay (module level, so rows are updated in place each second). */
function Row({ k, v, c }: { k: string; v: string; c?: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
      <span style={{ color: 'rgba(255,255,255,0.55)' }}>{k}</span>
      <span className="num" style={{ color: c || 'var(--text-1)' }}>
        {v}
      </span>
    </div>
  )
}

export function PerformanceOverlay({
  session,
  level,
  position,
  scale,
  opacity,
  onMove
}: {
  session: StreamSession
  level: OverlayLevel
  position: { x: number; y: number }
  scale: number
  opacity: number
  onMove: (p: { x: number; y: number }) => void
}) {
  const [s, setS] = useState<StreamStatsSnapshot | null>(session.latestStats())
  const hist = useRef<History>({ rtt: [], jb: [], kbps: [] })
  const [intervals, setIntervals] = useState<number[]>([])
  const [pos, setPos] = useState(position)
  const drag = useRef<{ dx: number; dy: number } | null>(null)

  useEffect(() => setPos(position), [position])

  useEffect(() => {
    const off = session.on('stats', (snap) => {
      const h = hist.current
      // New arrays (not in-place pushes) so the sparklines see a changed value and redraw.
      const next = (a: number[], v: number | null) => (v === null ? a : [...a.slice(-89), v])
      h.rtt = next(h.rtt, snap.rttMs)
      h.jb = next(h.jb, snap.jitterBufferMs)
      h.kbps = next(h.kbps, snap.bitrateKbps)
      setS(snap)
      if (level === 'engineering') setIntervals(session.renderer.frameIntervals().slice(-90))
    })
    return off
  }, [session, level])

  if (level === 'off') return null

  const onDown = (e: React.PointerEvent) => {
    drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return
    setPos({ x: Math.max(0, e.clientX - drag.current.dx), y: Math.max(0, e.clientY - drag.current.dy) })
  }
  const onUp = () => {
    if (drag.current) onMove(pos)
    drag.current = null
  }

  const tone = (v: number | null, warn: number, bad: number) => (v === null ? '' : v >= bad ? 'var(--danger)' : v >= warn ? 'var(--warn)' : 'var(--text-1)')

  const passes = session.renderer.passCosts()

  return (
    <div
      onPointerDown={onDown}
      onPointerMove={onPointerMove}
      onPointerUp={onUp}
      role="region"
      aria-label="Performance overlay"
      style={{
        position: 'absolute',
        left: pos.x,
        top: pos.y,
        transform: `scale(${scale})`,
        transformOrigin: 'top left',
        background: `rgba(8,10,11,${opacity})`,
        border: '1px solid rgba(255,255,255,0.08)',
        borderRadius: 10,
        padding: level === 'minimal' ? '6px 10px' : '10px 12px',
        font: '12px/1.45 var(--font-mono)',
        color: 'var(--text-1)',
        zIndex: 20,
        cursor: 'move',
        minWidth: level === 'minimal' ? 0 : 230,
        backdropFilter: 'blur(6px)',
        contain: 'layout paint'
      }}
    >
      {!s ? (
        <span style={{ color: 'rgba(255,255,255,0.55)' }}>Waiting for statistics…</span>
      ) : level === 'minimal' ? (
        <div style={{ display: 'flex', gap: 14 }} className="num">
          <span>{s.fps.toFixed(0)} fps</span>
          <span style={{ color: tone(s.rttMs, 80, 150) }}>{fmt.ms(s.rttMs)} ms</span>
          <span>{fmt.mbps(s.bitrateKbps)} Mb/s</span>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Row k="Resolution" v={s.width ? `${s.width}×${s.height}` : '—'} />
          <Row k="Frame rate" v={`${s.fps.toFixed(1)} fps`} />
          <Row k="Codec" v={s.codec} />
          <Row k="Bitrate" v={`${fmt.mbps(s.bitrateKbps)} Mb/s`} />
          <Row k="Network RTT" v={`${fmt.ms(s.rttMs)} ms`} c={tone(s.rttMs, 80, 150)} />
          <Row k="Jitter" v={`${fmt.ms(s.jitterMs, 1)} ms`} c={tone(s.jitterMs, 8, 20)} />
          <Row k="Packet loss" v={fmt.pct(s.packetLossPct, 2)} c={tone(s.packetLossPct, 0.5, 2)} />
          <Row k="Decode" v={`${fmt.ms(s.decodeMsAvg, 2)} ms`} />
          <Row k="Client pipeline" v={`${fmt.ms(s.receiveToPresentMs, 1)} ms (p95 ${fmt.ms(s.receiveToPresentP95Ms, 0)})`} />
          <Row k="GPU enhance" v={s.renderGpuMs === null ? 'off' : `${s.renderGpuMs.toFixed(2)} ms`} />
          <Row k="Dropped" v={`${s.framesDropped} (${fmt.pct(s.framesDroppedPct, 2)})`} c={tone(s.framesDroppedPct, 0.5, 2)} />
          {level === 'engineering' && (
            <>
              <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '6px 0' }} />
              <Row k="Jitter buffer" v={`${fmt.ms(s.jitterBufferMs, 1)} ms (target ${session.currentJitterTarget()})`} />
              <Row k="Processing" v={`${fmt.ms(s.processingDelayMs, 1)} ms`} />
              <Row k="Frame σ" v={`${fmt.ms(s.interFrameStdMs, 2)} ms`} />
              <Row k="Display rate" v={`${s.displayFps.toFixed(1)} fps`} />
              <Row k="NACK / PLI / freeze" v={`${s.nackCount} / ${s.pliCount} / ${s.freezeCount}`} />
              <Row k="Packets" v={`${s.packetsReceived} rx · ${s.packetsLost} lost`} />
              <Row k="Audio concealed" v={fmt.pct(s.audioConcealedPct, 2)} />
              <Row k="Decoder" v={`${s.decoderImplementation}${s.powerEfficientDecoder ? ' (HW)' : s.powerEfficientDecoder === false ? ' (SW)' : ''}`} />
              <Row k="Path" v={`${s.candidateType}→${s.remoteCandidateType} ${s.protocol}${s.relayed ? ' relay' : ''}${s.ipv6 ? ' v6' : ''}`} />
              {s.availableIncomingKbps !== null && <Row k="BW estimate" v={`${fmt.mbps(s.availableIncomingKbps)} Mb/s`} />}
              {s.renderGpuMs !== null && <Row k="Passes" v={`${fmt.ms(passes.prepare, 2)} / ${fmt.ms(passes.scale, 2)} / ${fmt.ms(passes.sharpen, 2)}`} />}
              <div style={{ marginTop: 6, color: 'rgba(255,255,255,0.55)' }}>Frame present interval (ms)</div>
              <Sparkline values={intervals} label="Frame presentation intervals" max={50} />
              <div style={{ marginTop: 4, color: 'rgba(255,255,255,0.55)' }}>RTT (ms)</div>
              <Sparkline values={hist.current.rtt} label="Round-trip time history" color="#4f97d4" />
              <div style={{ marginTop: 4, color: 'rgba(255,255,255,0.55)' }}>Jitter buffer (ms)</div>
              <Sparkline values={hist.current.jb} label="Jitter buffer history" color="#c4922a" />
            </>
          )}
        </div>
      )}
    </div>
  )
}

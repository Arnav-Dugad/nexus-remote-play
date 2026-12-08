import { useEffect, useMemo, useRef, useState } from 'react'

export interface Point {
  t: number
  v: number | null
}

function niceMax(v: number): number {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
}

/**
 * Single-measure time chart (SVG). One y-scale per chart by design: different measures go in
 * separate charts. Hover shows a crosshair and a tooltip with the exact value.
 */
export function TimeChart({
  data,
  unit,
  color = 'var(--viz-1)',
  height = 160,
  label,
  digits = 0,
  threshold
}: {
  data: Point[]
  unit: string
  color?: string
  height?: number
  label: string
  digits?: number
  threshold?: { value: number; label: string }
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const pad = { l: 44, r: 12, t: 10, b: 22 }
  const w = Math.max(100, width)
  const h = height
  const pts = data.filter((d) => d.v !== null && Number.isFinite(d.v)) as { t: number; v: number }[]
  const geo = useMemo(() => {
    if (pts.length < 2) return null
    const t0 = pts[0].t
    const t1 = pts[pts.length - 1].t
    const maxV = niceMax(Math.max(...pts.map((p) => p.v), threshold?.value ?? 0) * 1.1)
    const x = (t: number) => pad.l + ((t - t0) / Math.max(1, t1 - t0)) * (w - pad.l - pad.r)
    const y = (v: number) => pad.t + (1 - v / maxV) * (h - pad.t - pad.b)
    // Break the line across gaps (missing samples) instead of interpolating through them.
    let d = ''
    let prevT = -Infinity
    const step = (t1 - t0) / Math.max(1, pts.length - 1)
    for (const p of pts) {
      d += `${p.t - prevT > step * 3 ? 'M' : 'L'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`
      prevT = p.t
    }
    return { t0, t1, maxV, x, y, d }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, w, h, threshold?.value])

  if (!geo) {
    return (
      <div ref={ref} className="faint" style={{ height, display: 'grid', placeItems: 'center', fontSize: 'var(--fs-13)' }}>
        Not enough data yet
      </div>
    )
  }

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * geo.maxV)
  const fmtTime = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const hp = hover !== null ? pts[hover] : null

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - r.left
    let best = 0
    let bd = Infinity
    pts.forEach((p, i) => {
      const dd = Math.abs(geo.x(p.t) - px)
      if (dd < bd) {
        bd = dd
        best = i
      }
    })
    setHover(best)
  }

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <svg width={w} height={h} role="img" aria-label={`${label} over time`} onMouseMove={onMove} onMouseLeave={() => setHover(null)} style={{ display: 'block' }}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={w - pad.r} y1={geo.y(v)} y2={geo.y(v)} stroke="var(--viz-grid)" strokeWidth={1} />
            <text x={pad.l - 8} y={geo.y(v) + 4} textAnchor="end" fontSize={11} fill="var(--text-3)" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {v.toFixed(v < 10 && geo.maxV < 10 ? 1 : 0)}
            </text>
          </g>
        ))}
        <text x={pad.l} y={h - 4} fontSize={11} fill="var(--text-3)">
          {fmtTime(geo.t0)}
        </text>
        <text x={w - pad.r} y={h - 4} fontSize={11} fill="var(--text-3)" textAnchor="end">
          {fmtTime(geo.t1)}
        </text>
        {threshold && (
          <g>
            <line x1={pad.l} x2={w - pad.r} y1={geo.y(threshold.value)} y2={geo.y(threshold.value)} stroke="var(--text-3)" strokeDasharray="4 4" strokeWidth={1} />
            <text x={w - pad.r} y={geo.y(threshold.value) - 4} textAnchor="end" fontSize={11} fill="var(--text-3)">
              {threshold.label}
            </text>
          </g>
        )}
        <path d={geo.d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {hp && (
          <g>
            <line x1={geo.x(hp.t)} x2={geo.x(hp.t)} y1={pad.t} y2={h - pad.b} stroke="var(--border-strong)" strokeWidth={1} />
            <circle cx={geo.x(hp.t)} cy={geo.y(hp.v)} r={4.5} fill={color} stroke="var(--surface-1)" strokeWidth={2} />
          </g>
        )}
      </svg>
      {hp && (
        <div
          role="status"
          style={{
            position: 'absolute',
            left: Math.min(w - 150, Math.max(0, geo.x(hp.t) + 10)),
            top: 4,
            background: 'var(--surface-4)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--r-sm)',
            padding: '6px 10px',
            fontSize: 'var(--fs-12)',
            pointerEvents: 'none',
            whiteSpace: 'nowrap'
          }}
        >
          <div className="faint">{new Date(hp.t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</div>
          <strong className="num">
            {hp.v.toFixed(digits)} {unit}
          </strong>
        </div>
      )}
    </div>
  )
}

/** Lightweight canvas sparkline for the in-game overlay (redrawn at most a few times per second). */
export function Sparkline({ values, width = 220, height = 40, color = '#2fb872', max, label }: { values: number[]; width?: number; height?: number; color?: string; max?: number; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    c.width = width * dpr
    c.height = height * dpr
    const g = c.getContext('2d')!
    g.scale(dpr, dpr)
    g.clearRect(0, 0, width, height)
    if (values.length < 2) return
    const m = max ?? Math.max(1, ...values) * 1.15
    g.strokeStyle = 'rgba(255,255,255,0.08)'
    g.lineWidth = 1
    g.beginPath()
    g.moveTo(0, height - 0.5)
    g.lineTo(width, height - 0.5)
    g.stroke()
    g.strokeStyle = color
    g.lineWidth = 1.5
    g.lineJoin = 'round'
    g.beginPath()
    values.forEach((v, i) => {
      const x = (i / (values.length - 1)) * width
      const y = height - Math.min(1, v / m) * (height - 2) - 1
      if (i === 0) g.moveTo(x, y)
      else g.lineTo(x, y)
    })
    g.stroke()
  }, [values, width, height, color, max])
  return <canvas ref={ref} style={{ width, height, display: 'block' }} role="img" aria-label={label} />
}

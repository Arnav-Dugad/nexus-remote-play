import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" disabled={disabled} onClick={() => onChange(!checked)} />
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Select<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <select className="select" value={value} aria-label={label} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Slider({ value, min, max, step = 0.01, onChange, label, format }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; label: string; format?: (v: number) => string }) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <div className="slider">
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} style={{ ['--pct' as string]: `${pct}%` }} onChange={(e) => onChange(parseFloat(e.target.value))} />
      <output>{format ? format(value) : value.toFixed(2)}</output>
    </div>
  )
}

export function Field({ title, description, children, id, lead }: { title: string; description?: ReactNode; children: ReactNode; id?: string; lead?: ReactNode }) {
  return (
    <div className="field" id={id} data-search={`${title} ${typeof description === 'string' ? description : ''}`.toLowerCase()}>
      <div className="label">
        <strong className={lead ? 'with-lead' : undefined}>
          {lead}
          {title}
        </strong>
        {description && <span>{description}</span>}
      </div>
      <div className="control">{children}</div>
    </div>
  )
}

export function Card({ title, icon, actions, children, className = '', style }: { title?: string; icon?: IconName; actions?: ReactNode; children: ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <section className={`card ${className}`} style={style}>
      {(title || actions) && (
        <div className="card-title">
          {title && <h2 data-icon={icon}>{title}</h2>}
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

export function Callout({ tone = 'info', icon, children }: { tone?: 'info' | 'warn' | 'danger' | 'ok' | 'neutral'; icon?: IconName; children: ReactNode }) {
  const i: IconName = icon ?? (tone === 'warn' || tone === 'danger' ? 'alert' : tone === 'ok' ? 'check' : 'info')
  return (
    <div className={`callout ${tone === 'neutral' ? '' : tone}`} role={tone === 'danger' ? 'alert' : undefined}>
      <Icon name={i} size={16} />
      <div>{children}</div>
    </div>
  )
}

export function Tip({ text, children }: { text: string; children: ReactNode }) {
  const id = useId()
  return (
    <span className="tooltip" aria-describedby={id}>
      {children}
      <span className="tip" role="tooltip" id={id}>
        {text}
      </span>
    </span>
  )
}

export function InfoTip({ text }: { text: string }) {
  return (
    <Tip text={text}>
      <button type="button" className="info-tip" aria-label={text}>
        <Icon name="info" size={14} />
      </button>
    </Tip>
  )
}

export function Modal({ title, children, onClose, actions }: { title: string; children: ReactNode; onClose?: () => void; actions?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  // The latest onClose, read through a ref: callers usually pass a new function on every render,
  // and re-running the setup each time would keep stealing focus back to the first button.
  const close = useRef(onClose)
  close.current = onClose
  // The element focused before the dialog opened (React's autoFocus inside the dialog has already
  // run by the time the effect does, so it is taken at the first render).
  const [prev] = useState(() => document.activeElement as HTMLElement | null)
  useEffect(() => {
    // A child marked autoFocus keeps focus; otherwise the first control gets it.
    if (!ref.current?.contains(document.activeElement)) ref.current?.querySelector<HTMLElement>('button, [href], input, select')?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && close.current) close.current()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      prev?.focus?.({ preventScroll: true })
    }
  }, [prev])
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <h2>{title}</h2>
        <div className="col" style={{ gap: 'var(--s3)', color: 'var(--text-2)' }}>
          {children}
        </div>
        {actions && <div className="row" style={{ justifyContent: 'flex-end', marginTop: 'var(--s2)' }}>{actions}</div>}
      </div>
    </div>
  )
}

export function StatTile({ label, value, unit, tone }: { label: string; value: ReactNode; unit?: string; tone?: 'ok' | 'warn' | 'danger' }) {
  const color = tone === 'ok' ? 'var(--ok)' : tone === 'warn' ? 'var(--warn)' : tone === 'danger' ? 'var(--danger)' : undefined
  return (
    <div className="stat">
      <span className="value" style={{ color }}>
        {value}
        {unit && <small>{unit}</small>}
      </span>
      <span className="label">{label}</span>
    </div>
  )
}

export const fmt = {
  ms: (v: number | null | undefined, d = 0) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(d)),
  pct: (v: number | null | undefined, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : `${v.toFixed(d)}%`),
  mbps: (kbps: number | null | undefined) => (kbps === null || kbps === undefined || !Number.isFinite(kbps) ? '—' : (kbps / 1000).toFixed(1)),
  bytes: (b: number | undefined) => (b === undefined ? '—' : b > 1e12 ? `${(b / 1e12).toFixed(2)} TB` : `${(b / 1e9).toFixed(0)} GB`),
  ago: (t: number) => {
    const s = (Date.now() - t) / 1000
    if (s < 60) return 'just now'
    if (s < 3600) return `${Math.round(s / 60)} min ago`
    if (s < 86400) return `${Math.round(s / 3600)} h ago`
    return new Date(t).toLocaleDateString()
  },
  duration: (ms: number) => {
    if (ms > 0 && ms < 59_500) return `${Math.max(1, Math.round(ms / 1000))} s`
    const m = Math.round(ms / 60000)
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`
  }
}

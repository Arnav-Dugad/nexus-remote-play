import { useCallback, useEffect, useState } from 'react'
import type { CaptureFile } from '../../../shared/types'
import { Icon } from '../components/Icon'
import { Segmented, fmt } from '../components/ui'
import { nx } from '../lib/bridge'
import { useStore } from '../lib/store'

const sizeLabel = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`)

export function CapturesScreen() {
  const { toast } = useStore()
  const [files, setFiles] = useState<CaptureFile[] | null>(null)
  const [filter, setFilter] = useState<'all' | 'screenshot' | 'clip'>('all')
  const [open, setOpen] = useState<number | null>(null)
  const load = useCallback(() => void nx().captures.list().then(setFiles), [])
  useEffect(load, [load])

  const shown = (files ?? []).filter((f) => filter === 'all' || f.kind === filter)
  const current = open !== null ? shown[open] : null

  const remove = async (f: CaptureFile) => {
    const r = await nx().captures.remove(f.name)
    if (r.ok) {
      toast({ title: 'Moved to the Recycle Bin', tone: 'ok' })
      setOpen(null)
      load()
    } else toast({ title: 'Could not delete', body: r.error.message, tone: 'danger' })
  }

  useEffect(() => {
    if (open === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null)
      else if (e.key === 'ArrowRight') setOpen((i) => (i === null ? null : Math.min(shown.length - 1, i + 1)))
      else if (e.key === 'ArrowLeft') setOpen((i) => (i === null ? null : Math.max(0, i - 1)))
      else if (e.ctrlKey && e.code === 'KeyC' && shown[open]?.kind === 'screenshot')
        void nx()
          .captures.copy(shown[open].name)
          .then((ok) => ok && toast({ title: 'Copied', body: 'Paste it anywhere with Ctrl+V.', tone: 'ok', key: 'copy' }))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, shown, toast])

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Captures</h1>
          <p>Screenshots (F8) and clips (F7) you take while playing.</p>
        </div>
        <div className="row">
          <Segmented
            label="Show"
            value={filter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'screenshot', label: 'Screenshots' },
              { value: 'clip', label: 'Clips' }
            ]}
            onChange={setFilter}
          />
          <button className="btn secondary" onClick={() => void nx().captures.reveal(null)}>
            Open folder
          </button>
        </div>
      </div>

      {files === null ? (
        <div className="capture-grid">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="skeleton" style={{ aspectRatio: '16 / 9' }} />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="empty" style={{ padding: '80px 0' }}>
          <Icon name="camera" size={34} />
          <h2>Nothing here yet</h2>
          <p className="muted">While streaming, press F8 for a screenshot or F7 to start and stop a clip.</p>
        </div>
      ) : (
        <div className="capture-grid stagger">
          {shown.map((f, i) => (
            <button key={f.name} className="capture" style={{ ['--i' as string]: Math.min(i, 12) }} onClick={() => setOpen(i)} aria-label={`Open ${f.kind} from ${new Date(f.modified).toLocaleString()}`}>
              {f.kind === 'screenshot' ? <img src={f.url} alt="" loading="lazy" /> : <video src={`${f.url}#t=0.5`} preload="metadata" muted />}
              <span className="capture-meta">
                {f.kind === 'clip' && <Icon name="play" size={12} />}
                {fmt.ago(f.modified)}
              </span>
            </button>
          ))}
        </div>
      )}

      {current && (
        <div className="lightbox" role="dialog" aria-label="Capture viewer" onMouseDown={(e) => e.target === e.currentTarget && setOpen(null)}>
          <div className="lightbox-media">{current.kind === 'screenshot' ? <img src={current.url} alt="" /> : <video src={current.url} controls autoPlay />}</div>
          <div className="lightbox-bar">
            <span>
              <strong>{current.kind === 'screenshot' ? 'Screenshot' : 'Clip'}</strong>
              <span className="muted">
                {' '}
                · {new Date(current.modified).toLocaleString()} · {sizeLabel(current.size)}
              </span>
            </span>
            <div className="row">
              {current.kind === 'screenshot' && (
                <button className="btn secondary sm" onClick={() => void nx().captures.copy(current.name).then((ok) => toast(ok ? { title: 'Copied', body: 'Paste it anywhere with Ctrl+V.', tone: 'ok', key: 'copy' } : { title: 'Could not copy this image', tone: 'danger' }))}>
                  <Icon name="copy" size={14} /> Copy
                </button>
              )}
              <button className="btn secondary sm" onClick={() => void nx().captures.reveal(current.name)}>
                Show in folder
              </button>
              <button className="btn ghost sm" onClick={() => void remove(current)}>
                <Icon name="trash" size={14} /> Delete
              </button>
              <button className="btn icon sm ghost" aria-label="Close" onClick={() => setOpen(null)}>
                <Icon name="close" size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

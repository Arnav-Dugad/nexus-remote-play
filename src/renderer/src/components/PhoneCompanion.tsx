import qrcode from 'qrcode-generator'
import { useEffect, useMemo, useState } from 'react'
import { nx } from '../lib/bridge'
import { useStore } from '../lib/store'
import { Icon } from './Icon'
import { Field, Switch } from './ui'

/** A QR code drawn as one SVG path (no image URL, so it works under the app's content policy). */
export function QrCode({ text, size = 168, label }: { text: string; size?: number; label: string }) {
  const { path, n } = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(text)
    qr.make()
    const count = qr.getModuleCount()
    let d = ''
    for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) if (qr.isDark(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`
    return { path: d, n: count + 4 }
  }, [text])
  return (
    <svg className="qr" width={size} height={size} viewBox={`0 0 ${n} ${n}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={n} height={n} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  )
}

/** Settings › General: turn the phone companion on and show the QR code to open it. */
export function PhoneCompanionField() {
  const { settings, saveSettings, toast } = useStore()
  const [info, setInfo] = useState<{ url: string; address: string; port: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (settings.companion.on) void nx().companion.info().then(setInfo)
  }, [settings.companion.on])
  const toggle = async (on: boolean) => {
    setBusy(true)
    setError(null)
    const r = await nx().companion.setEnabled(on)
    setBusy(false)
    if (!r.ok) {
      setError(r.error.message)
      return
    }
    setInfo(r.value)
    await saveSettings((x) => ({ ...x, companion: { on } }))
  }
  return (
    <>
      <Field title="Phone as a second screen" description="Your stream's stats, the game and its next achievements on your phone, over your home Wi-Fi. Read-only.">
        <Switch label="Phone as a second screen" checked={settings.companion.on} disabled={busy} onChange={(v) => void toggle(v)} />
      </Field>
      {error && <p className="faint" style={{ color: 'var(--danger)', margin: '0 0 8px' }}>{error}</p>}
      {settings.companion.on && info && (
        <div className="companion">
          <QrCode text={info.url} label="QR code to open the phone page" />
          <div className="col" style={{ gap: 8, minWidth: 0 }}>
            <strong>Scan with your phone's camera</strong>
            <span className="muted" style={{ fontSize: 13 }}>
              Your phone must be on the same Wi-Fi as this PC. If Windows asks, allow Arnav Xbox Streaming on <b>private networks</b> only.
            </span>
            <code className="companion-url">{info.url.replace(/\?k=.*/, '?k=…')}</code>
            <div className="row" style={{ gap: 8 }}>
              <button
                className="btn sm"
                onClick={() =>
                  void navigator.clipboard.writeText(info.url).then(() => toast({ title: 'Link copied', body: 'Open it on a phone on the same Wi-Fi.', tone: 'ok' }))
                }
              >
                <Icon name="copy" size={14} /> Copy link
              </button>
              <button className="btn sm ghost" onClick={() => void toggle(false).then(() => toggle(true))}>
                <Icon name="refresh" size={14} /> New link
              </button>
            </div>
            <span className="faint" style={{ fontSize: 12 }}>The link has a secret key and changes every time this is turned on or the app restarts. "New link" makes old ones stop working.</span>
          </div>
        </div>
      )}
    </>
  )
}

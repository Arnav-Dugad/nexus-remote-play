import { useState } from 'react'
import { nx } from '../lib/bridge'
import { useStore } from '../lib/store'
import { useBrandAsset } from './Artwork'
import { Icon } from './Icon'
import { Callout } from './ui'

/** Microsoft sign-in. Both flows run on Microsoft's own pages; Arnav Xbox Streaming never handles the password. */
export function SignInPanel({ compact = false, onDone }: { compact?: boolean; onDone?: () => void }) {
  const { toast } = useStore()
  const [busy, setBusy] = useState<'browser' | 'code' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const accountLogo = useBrandAsset('logo-account')

  const run = async (kind: 'browser' | 'code') => {
    setBusy(kind)
    setError(null)
    const r = kind === 'browser' ? await nx().auth.signInBrowser() : await nx().auth.signInDeviceCode()
    setBusy(null)
    if (r.ok) {
      toast({ title: `Signed in as ${r.value.gamertag ?? 'your Xbox profile'}`, tone: 'ok' })
      onDone?.()
    } else if (!/cancel/i.test(r.error.code + r.error.message)) {
      setError(r.error.message)
    }
  }

  return (
    <div className="col" style={{ gap: 'var(--s4)' }}>
      <div className={compact ? 'row wrap' : 'col'} style={{ gap: 'var(--s3)', alignItems: compact ? 'center' : 'stretch' }}>
        <button className="btn primary lg" disabled={!!busy} onClick={() => void run('browser')}>
          {busy === 'browser' ? <span className="spinner" style={{ borderTopColor: 'var(--text-inverse)' }} /> : accountLogo ? <img src={accountLogo} alt="" style={{ width: 18, height: 18 }} /> : <Icon name="user" size={18} />}
          Sign in with Microsoft
        </button>
        <button className="btn lg" disabled={!!busy} onClick={() => void run('code')}>
          {busy === 'code' ? <span className="spinner" /> : <Icon name="link" size={18} />}
          Use a code on another device
        </button>
      </div>
      {error && <Callout tone="danger">{error}</Callout>}
      {!compact && (
        <p className="faint" style={{ fontSize: 'var(--fs-12)' }}>
          You sign in on Microsoft's own page. Arnav Xbox Streaming receives a sign-in token, not your password, and stores it encrypted with Windows DPAPI for your Windows account only.
        </p>
      )}
    </div>
  )
}

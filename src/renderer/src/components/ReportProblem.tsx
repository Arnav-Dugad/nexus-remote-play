import { useEffect, useState } from 'react'
import { nx } from '../lib/bridge'
import { useStore } from '../lib/store'
import { Modal } from './ui'

/** Opens the problem report from anywhere (optionally with extra context, e.g. a stream error). */
export function openReportProblem(context?: Record<string, unknown>): void {
  window.dispatchEvent(new CustomEvent('nx-report-problem', { detail: context ?? {} }))
}

/**
 * Report a problem: the user describes it, the app saves a full (redacted) diagnostics file and
 * opens a pre-filled GitHub issue to review and post, with the file ready to drag in.
 */
export function ReportProblem() {
  const { toast, probe } = useStore()
  const [context, setContext] = useState<Record<string, unknown> | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const on = (e: Event) => {
      setText('')
      setContext((e as CustomEvent<Record<string, unknown>>).detail ?? {})
    }
    window.addEventListener('nx-report-problem', on)
    return () => window.removeEventListener('nx-report-problem', on)
  }, [])
  if (!context) return null
  const send = async (openGitHub: boolean) => {
    setBusy(true)
    const r = await nx().logs.reportProblem(text, { ...context, probe })
    setBusy(false)
    if (!r.ok) return toast({ title: 'Could not make the report', body: r.error.message, tone: 'danger' })
    setContext(null)
    if (openGitHub) await nx().app.openExternal(r.value.url)
    toast({ title: openGitHub ? 'Report ready on GitHub' : 'Report saved', body: openGitHub ? 'Check it, drag the diagnostics file in from File Explorer, then post it.' : r.value.file, tone: 'ok' })
  }
  return (
    <Modal
      title="Report a problem"
      onClose={() => setContext(null)}
      actions={
        <>
          <button className="btn ghost" onClick={() => void send(false)} disabled={busy}>
            Only save the file
          </button>
          <button className="btn primary" onClick={() => void send(true)} disabled={busy}>
            {busy ? 'Preparing…' : 'Open on GitHub'}
          </button>
        </>
      }
    >
      <label className="col" style={{ gap: 6 }}>
        <span style={{ color: 'var(--text-1)', fontWeight: 600 }}>What went wrong?</span>
        <textarea className="input report-text" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="For example: the picture froze after about 10 minutes of GTA VI, then the stream disconnected." autoFocus />
      </label>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        A new issue opens on GitHub with your words, your app version, PC and last session filled in, so you can read and edit everything before posting. A full diagnostics file is saved to Documents › Arnav Xbox Streaming › Reports for you to attach. It never includes sign-in details, account or console IDs, or your public IP address.
      </p>
    </Modal>
  )
}

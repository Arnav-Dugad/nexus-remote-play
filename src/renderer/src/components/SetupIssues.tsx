import { useState } from 'react'
import { setupChecks } from '../lib/setupCheck'
import { useStore } from '../lib/store'
import { streamingIssues, useXboxStatus } from '../lib/xbl'
import { Icon } from './Icon'

/**
 * Remote Play setup, checked on its own: nothing is shown while everything is fine. When something
 * needs the player (a console setting, an Xbox Live outage), only those items appear, each with
 * what to do.
 */
export function SetupIssues() {
  const s = useStore()
  const status = useXboxStatus(s.account.signedIn).data
  const checks = setupChecks({ signedIn: s.account.signedIn, consoles: s.consoles, consolesLoading: s.consolesLoading, status, streamingIssues: streamingIssues(status).map((i) => i.service), probe: s.probe })
  const [dismissed, setDismissed] = useState<string[]>(() => JSON.parse(localStorage.getItem('nx.setupDismissed') ?? '[]') as string[])
  // Sign-in and "no console" are the Home card's own message; a noted warning stays dismissed.
  const problems = checks.filter((c) => (c.state === 'fail' || (c.state === 'warn' && !dismissed.includes(c.id))) && c.id !== 'signin' && c.id !== 'consoles')
  if (!problems.length) return null
  const dismiss = (id: string) => {
    const next = [...dismissed, id]
    localStorage.setItem('nx.setupDismissed', JSON.stringify(next))
    setDismissed(next)
  }
  const blocking = problems.some((p) => p.state === 'fail')
  return (
    <section className={`setup-issues ${blocking ? 'fail' : 'warn'}`} aria-label="Needs your attention">
      <ul>
        {problems.map((c) => (
          <li key={c.id}>
            <span className="setup-icon" aria-hidden>
              <Icon name="alert" size={15} />
            </span>
            <span className="txt">
              <strong>{c.label}</strong>
              <span>{c.detail}</span>
            </span>
            {c.state === 'warn' && (
              <button className="btn sm ghost" onClick={() => dismiss(c.id)}>
                Got it
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

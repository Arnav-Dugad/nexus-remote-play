import { useState } from 'react'
import { awayAdvice, runNatCheck, type AwayAdvice, type NatResult } from '../lib/natCheck'
import { useStore } from '../lib/store'
import { Icon } from './Icon'

const NAT_LABEL: Record<NatResult['kind'], string> = { open: 'Open (no NAT)', cone: 'Allows direct connections', symmetric: 'Strict (symmetric NAT)', 'udp-blocked': 'Game traffic blocked' }

/**
 * One button that checks the network this PC is on (Xbox latency, NAT type, IPv6) and says in plain
 * words what to expect, at home or away. Asks two public STUN servers only when clicked.
 */
export function ConnectionCheck() {
  const { probe, runProbe, account, history } = useStore()
  const [step, setStep] = useState(-1)
  const [result, setResult] = useState<{ nat: NatResult; advice: AwayAdvice; rtt: number | null } | null>(null)
  const steps = ['This network', 'Direct or relayed', 'Distance to Xbox']
  const past = {
    direct: history.filter((h) => h.summary.candidateType !== 'relay').map((h) => h.summary.medianRttMs).filter((v): v is number => v !== null),
    relay: history.filter((h) => h.summary.candidateType === 'relay').map((h) => h.summary.medianRttMs).filter((v): v is number => v !== null)
  }
  const run = async () => {
    setResult(null)
    setStep(0)
    let p = probe
    if (account.signedIn) p = (await runProbe(false)) ?? p
    setStep(1)
    const nat = await runNatCheck()
    setStep(2)
    await new Promise((r) => setTimeout(r, 300))
    setResult({ nat, advice: awayAdvice(nat, p?.tcpRttMedianMs ?? null, p?.connectionType === 'wifi', past), rtt: p?.tcpRttMedianMs ?? null })
    setStep(3)
  }
  const busy = step >= 0 && step < 3
  return (
    <div className="col away">
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <button className="btn primary" onClick={() => void run()} disabled={busy}>
          {busy ? <span className="spinner" style={{ borderTopColor: 'var(--text-inverse)' }} /> : <Icon name="route" size={16} />} {result ? 'Check again' : 'Check my connection'}
        </button>
        {step >= 0 && (
          <ol className="away-steps" aria-label="Progress">
            {steps.map((label, i) => (
              <li key={label} className={i < step ? 'done' : i === step ? 'now' : ''}>
                <Icon name={i < step ? 'check' : 'clock'} size={13} /> {label}
              </li>
            ))}
          </ol>
        )}
      </div>
      {result && (
        <div className={`away-verdict ${result.advice.path}`} role="status">
          <div className="away-head">
            <strong>{result.advice.headline}</strong>
            <span className="away-chips">
              <span className="chip static">{NAT_LABEL[result.nat.kind]}</span>
              {result.nat.ipv6 && <span className="chip static">IPv6</span>}
              {result.rtt !== null && <span className="chip static">Xbox {Math.round(result.rtt)} ms</span>}
            </span>
          </div>
          <ul>
            {result.advice.points.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>The app picks its stream settings from your connection by itself; there is nothing to change.</p>
        </div>
      )}
    </div>
  )
}

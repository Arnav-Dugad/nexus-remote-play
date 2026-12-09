import { allProfiles } from '../../../shared/profiles'
import { useMemo, useState } from 'react'
import { percentile } from '../../../engine/stats/rolling'
import type { NetworkProbeResult, SessionRecord } from '../../../shared/types'
import { TimeChart } from '../components/Charts'
import { Icon } from '../components/Icon'
import { Callout, Card, InfoTip, StatTile, fmt, Select } from '../components/ui'
import { nx } from '../lib/bridge'
import { useXboxStatus } from '../lib/xbl'
import { openReportProblem } from '../components/ReportProblem'
import { useStore } from '../lib/store'
import { awayAdvice, runNatCheck, type AwayAdvice, type NatResult } from '../lib/natCheck'

interface Finding {
  tone: 'ok' | 'warn' | 'danger' | 'info'
  title: string
  detail: string
}

/** Turns measurements into actionable explanations. Only states what the data supports. */
export function diagnose(probe: NetworkProbeResult | null, rec: SessionRecord | null): Finding[] {
  const f: Finding[] = []
  if (probe?.connectionType === 'wifi') {
    const sig = probe.wifi?.signalPct
    if (sig !== undefined && sig < 60) f.push({ tone: 'warn', title: 'Weak Wi-Fi signal', detail: `Signal is ${sig}%. Weak signals cause retransmissions that show up as jitter and loss. Move closer to the router or use Ethernet.` })
    if (probe.wifi?.band && /2\.4/.test(probe.wifi.band)) f.push({ tone: 'warn', title: '2.4 GHz band', detail: '2.4 GHz is crowded and slower. Connect to the 5 GHz or 6 GHz network if your router offers one.' })
    if (!f.length) f.push({ tone: 'info', title: 'Wi-Fi connection', detail: 'Wi-Fi works, but Ethernet removes a common source of jitter for long sessions.' })
  }
  if (probe?.tcpRttJitterMs !== null && probe?.tcpRttJitterMs !== undefined && probe.tcpRttJitterMs > 10)
    f.push({ tone: 'warn', title: 'Unstable latency to Xbox servers', detail: `Successive connection times varied by ${probe.tcpRttJitterMs.toFixed(1)} ms on average. Something on the network (downloads, other devices) may be competing for bandwidth.` })
  if (rec) {
    const s = rec.summary
    if ((s.lossPct ?? 0) > 1) f.push({ tone: 'danger', title: 'Packet loss during the session', detail: `${s.lossPct!.toFixed(2)}% of video packets were lost. Above ~1% the picture shows smearing and recovery keyframes. Try the Long Distance profile or a lower resolution.` })
    else if ((s.lossPct ?? 0) > 0.2) f.push({ tone: 'warn', title: 'Light packet loss', detail: `${s.lossPct!.toFixed(2)}% loss was recovered by retransmission. Usually invisible, but watch for spikes in the chart.` })
    if ((s.p95RttMs ?? 0) > (s.medianRttMs ?? 0) * 1.6 && (s.p95RttMs ?? 0) > 40) f.push({ tone: 'warn', title: 'Latency spikes', detail: `Median RTT was ${fmt.ms(s.medianRttMs)} ms but the 95th percentile reached ${fmt.ms(s.p95RttMs)} ms. Spikes like this are usually congestion on a shared link or a route change.` })
    if ((s.droppedPct ?? 0) > 0.5) f.push({ tone: 'warn', title: 'Dropped frames on this PC', detail: `${s.droppedPct!.toFixed(2)}% of frames were dropped after arriving. Check the decoder in the Engineering overlay and use the Competitive profile to rule out enhancement cost.` })
    const reqH = s.requestedTier === '720p' ? 720 : s.requestedTier ? 1080 : 0
    const mostH = parseInt((s.resolutionsSeen?.[0]?.resolution ?? s.resolution).split('x')[1] ?? '0', 10)
    if (reqH && mostH && mostH < reqH) {
      const seen = (s.resolutionsSeen ?? []).map((r) => `${r.resolution} for ${r.seconds} s`).join(', ')
      f.push({
        tone: 'info',
        title: `Console sent ${mostH}p although ${s.requestedTier} was requested`,
        detail:
          s.lowStart === 'retried'
            ? `Observed: ${seen || s.resolution}${s.serverResolution ? `; console reported ${s.serverResolution}` : ''}. The connection was healthy, so the app started a fresh stream to get full resolution (Settings › General › Fix low-resolution starts).`
            : s.lowStart === 'prompted'
              ? `Observed: ${seen || s.resolution}${s.serverResolution ? `; console reported ${s.serverResolution}` : ''}. The connection was healthy but the console started low again soon after a fresh start; the stream offered a Reconnect button.`
              : `Observed: ${seen || s.resolution}${s.serverResolution ? `; console reported ${s.serverResolution}` : ''}. The Xbox encoder picks the resolution from its own bandwidth estimate and can lower it at any time. On Wi-Fi it often starts lower; try the 1080p HQ tier or Ethernet, and compare in the next session.`
      })
    }
    if (s.candidateType === 'relay') f.push({ tone: 'info', title: 'Relayed connection', detail: 'This session went through a TURN relay. Compare its RTT with direct sessions below to see if the relay helps.' })
    if (!f.some((x) => x.tone !== 'info') && (s.stabilityScore ?? 0) >= 80) f.push({ tone: 'ok', title: 'Healthy session', detail: `Stability ${s.stabilityScore}/100 with ${fmt.ms(s.medianRttMs)} ms median RTT.` })
  }
  return f
}

export function NetworkLab() {
  const { probe, probing, runProbe, history, account, navigate, toast, refreshHistory, netKey, settings, saveSettings } = useStore()
  const [selected, setSelected] = useState<string | null>(null)
  const rec = history.find((h) => h.id === selected) ?? history[0] ?? null
  const findings = diagnose(probe, rec)

  const relayCompare = useMemo(() => {
    const group = (relay: boolean) => history.filter((h) => (h.summary.candidateType === 'relay') === relay).map((h) => h.summary.medianRttMs).filter((v): v is number => v !== null)
    return { direct: group(false), relay: group(true) }
  }, [history])

  const exportReport = async () => {
    const r = await nx().logs.exportReport({ probe, latestSession: rec ? { ...rec, consoleName: '[redacted]', consoleId: '[redacted]' } : null })
    if (r.ok && r.value) toast({ title: 'Diagnostic report saved', body: `${r.value}. Personal data and tokens were removed.`, tone: 'ok' })
    else if (!r.ok) toast({ title: 'Export failed', body: r.error.message, tone: 'danger' })
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Network Lab</h1>
          <p>Measured connection quality between this PC, Xbox streaming servers and your console.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => openReportProblem({ latestSession: rec ? { ...rec, consoleName: '[redacted]', consoleId: '[redacted]' } : null })}>
            <Icon name="alert" size={16} /> Report a problem
          </button>
          <button className="btn" onClick={() => void exportReport()}>
            <Icon name="file" size={16} /> Export report
          </button>
          <button className="btn primary" disabled={probing || !account.signedIn} onClick={() => void runProbe(false)}>
            {probing ? <span className="spinner" style={{ borderTopColor: 'var(--text-inverse)' }} /> : <Icon name="pulse" size={16} />} Run test
          </button>
        </div>
      </div>

      <div className="grid cols-3">
        <Card title="This PC" icon={probe?.connectionType === 'wifi' ? 'wifi' : 'ethernet'}>
          {!probe ? (
            <p className="faint">Run a test to inspect your connection.</p>
          ) : (
            <div className="col" style={{ gap: 'var(--s2)', fontSize: 'var(--fs-13)' }}>
              <div className="row between">
                <span className="muted">Connection</span>
                <strong>{probe.connectionType === 'wifi' ? 'Wi-Fi' : probe.connectionType === 'ethernet' ? 'Ethernet' : 'Unknown'}</strong>
              </div>
              {probe.wifi && (
                <>
                  <div className="row between">
                    <span className="muted">Signal</span>
                    <strong className="num">{probe.wifi.signalPct ?? '—'}%</strong>
                  </div>
                  <div className="row between">
                    <span className="muted">Band / channel</span>
                    <strong>
                      {probe.wifi.band ?? '—'} / {probe.wifi.channel ?? '—'}
                    </strong>
                  </div>
                  <div className="row between">
                    <span className="muted">Standard</span>
                    <strong>{probe.wifi.radioType ?? '—'}</strong>
                  </div>
                  <div className="row between">
                    <span className="muted">Link rate</span>
                    <strong className="num">
                      {probe.wifi.receiveRateMbps ?? '—'} / {probe.wifi.transmitRateMbps ?? '—'} Mb/s
                    </strong>
                  </div>
                </>
              )}
              <div className="row between">
                <span className="muted">IPv4 addresses</span>
                <strong className="num">{probe.interfaces.filter((i) => i.family === 'IPv4').length}</strong>
              </div>
              <div className="row between">
                <span className="muted">IPv6 to Xbox region</span>
                <strong>{probe.ipv6Reachable === null ? '—' : probe.ipv6Reachable ? 'Reachable' : 'Not available'}</strong>
              </div>
              {netKey && (
                <div className="net-profile">
                  <span>
                    Profile on this network
                    <span className="faint">{netKey === 'ethernet' ? 'Used whenever this PC is wired' : 'Used whenever this PC is on this Wi-Fi'}</span>
                  </span>
                  <Select
                    label="Profile on this network"
                    value={settings.networkProfiles[netKey] ?? ''}
                    options={[{ value: '', label: 'No automatic profile' }, ...allProfiles(settings.customProfiles).map((p) => ({ value: p.id, label: p.name }))]}
                    onChange={(v) =>
                      void saveSettings((x) => {
                        const networkProfiles = { ...x.networkProfiles }
                        if (v) networkProfiles[netKey] = v
                        else delete networkProfiles[netKey]
                        return { ...x, networkProfiles }
                      })
                    }
                  />
                </div>
              )}
            </div>
          )}
        </Card>
        <Card title="Xbox streaming region" icon="globe" actions={<InfoTip text="TCP connection time to the Xbox streaming service region assigned to your account. This is a path to Microsoft's servers, not to your console." />}>
          {!probe ? (
            <p className="faint">{account.signedIn ? 'Run a test to measure.' : 'Sign in to measure.'}</p>
          ) : (
            <div className="col">
              <div className="grid cols-2">
                <StatTile label="Median connect time" value={fmt.ms(probe.tcpRttMedianMs)} unit="ms" />
                <StatTile label="Variation" value={fmt.ms(probe.tcpRttJitterMs, 1)} unit="ms" />
              </div>
              <span className="faint mono" style={{ fontSize: 11 }}>{probe.regionHost ?? '—'}</span>
              <XboxLiveStatusLine />
              <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>Samples: {probe.tcpRttSamplesMs.join(', ') || '—'}</span>
            </div>
          )}
        </Card>
        <Card title="Route" icon="route" actions={<button className="btn sm" disabled={probing || !account.signedIn} onClick={() => void runProbe(true)}>Trace route</button>}>
          {probe?.route?.length ? (
            <div className="mono faint" style={{ maxHeight: 170, overflowY: 'auto', fontSize: 11, lineHeight: 1.6, userSelect: 'text' }}>
              {probe.route.map((h) => (
                <div key={h}>{h}</div>
              ))}
            </div>
          ) : (
            <p className="faint">Trace the hops to the streaming region (takes up to a minute). Useful to see whether international traffic takes an unusual path.</p>
          )}
        </Card>
      </div>

      {probe?.errors.length ? <Callout tone="warn">{probe.errors.slice(0, 3).join(' · ')}</Callout> : null}

      {findings.length > 0 && (
        <Card title="Diagnosis" icon="info">
          <div className="col">
            {findings.map((f) => (
              <Callout key={f.title} tone={f.tone}>
                <strong style={{ color: 'var(--text-1)' }}>{f.title}.</strong> {f.detail}
              </Callout>
            ))}
          </div>
        </Card>
      )}

      <AwayCheck past={relayCompare} />

      <Card
        title={rec ? `Session · ${rec.consoleName} · ${new Date(rec.startedAt).toLocaleString()}` : 'Session history'}
        icon="chart"
        actions={rec && <span className={`badge ${(rec.summary.stabilityScore ?? 0) >= 80 ? 'ok' : (rec.summary.stabilityScore ?? 0) >= 55 ? 'warn' : 'danger'}`}>Stability {rec.summary.stabilityScore ?? '—'}</span>}
      >
        {!rec ? (
          <p className="faint">After your first session, round-trip time, jitter, loss and bitrate are charted here.</p>
        ) : (
          <div className="col" style={{ gap: 'var(--s5)' }}>
            <div className="grid cols-4">
              <StatTile label="Median RTT" value={fmt.ms(rec.summary.medianRttMs)} unit="ms" />
              <StatTile label="95th percentile RTT" value={fmt.ms(rec.summary.p95RttMs)} unit="ms" />
              <StatTile label="Median jitter" value={fmt.ms(rec.summary.medianJitterMs, 1)} unit="ms" />
              <StatTile label="Average bitrate" value={fmt.mbps(rec.summary.avgBitrateKbps)} unit="Mb/s" />
            </div>
            <div className="grid cols-2">
              <div>
                <span className="eyebrow">Round-trip time to console (ms)</span>
                <TimeChart label="Round-trip time" unit="ms" data={rec.timeline.map((p) => ({ t: p.t, v: p.rtt }))} color="var(--viz-1)" />
              </div>
              <div>
                <span className="eyebrow">Video jitter (ms)</span>
                <TimeChart label="Jitter" unit="ms" digits={1} data={rec.timeline.map((p) => ({ t: p.t, v: p.jitter }))} color="var(--viz-2)" />
              </div>
              <div>
                <span className="eyebrow">Packet loss (%)</span>
                <TimeChart label="Packet loss" unit="%" digits={2} data={rec.timeline.map((p) => ({ t: p.t, v: p.loss }))} color="var(--viz-3)" threshold={{ value: 1, label: '1%' }} />
              </div>
              <div>
                <span className="eyebrow">Received bitrate (Mb/s)</span>
                <TimeChart label="Bitrate" unit="Mb/s" digits={1} data={rec.timeline.map((p) => ({ t: p.t, v: p.kbps / 1000 }))} color="var(--viz-4)" />
              </div>
            </div>
            <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>
              {rec.summary.requestedTier ? `Requested ${rec.summary.requestedTier} · ` : ''}received {(rec.summary.resolutionsSeen ?? []).map((r) => `${r.resolution} (${r.seconds} s)`).join(', ') || rec.summary.resolution} · {rec.summary.codec} · path {rec.summary.candidateType} · ended: {rec.endReason}
            </span>
          </div>
        )}
      </Card>

      {history.length > 0 && (
        <Card title="All sessions" icon="clock" actions={<button className="btn sm ghost" onClick={async () => { await nx().session.clearHistory(); await refreshHistory() }}>Clear history</button>}>
          <table className="table">
            <thead>
              <tr>
                <th>Started</th>
                <th>Console</th>
                <th>Duration</th>
                <th>Median / p95 RTT</th>
                <th>Loss</th>
                <th>Path</th>
                <th>Stability</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id} onClick={() => setSelected(h.id)} style={{ cursor: 'pointer', background: rec?.id === h.id ? 'var(--surface-2)' : undefined }}>
                  <td>{new Date(h.startedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                  <td>{h.consoleName}</td>
                  <td className="muted">{fmt.duration(h.endedAt - h.startedAt)}</td>
                  <td>
                    {fmt.ms(h.summary.medianRttMs)} / {fmt.ms(h.summary.p95RttMs)} ms
                  </td>
                  <td>{fmt.pct(h.summary.lossPct, 2)}</td>
                  <td className="muted">{h.summary.candidateType}</td>
                  <td>{h.summary.stabilityScore ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <div className="grid cols-2">
        <Card title="Why distance matters" icon="globe">
          <div className="col muted" style={{ fontSize: 'var(--fs-13)' }}>
            <p>
              Light in optical fibre travels at about 200 km per millisecond. Jubail and Manipal are roughly 3,000 km apart in a straight line, so even a perfect straight fibre would need about <strong style={{ color: 'var(--text-1)' }}>30 ms for a round trip</strong>.
            </p>
            <p>
              Real routes follow submarine cables and peering points (often via the Gulf, Mumbai or Chennai), so a realistic floor is higher. No client software can remove propagation delay. What Arnav Xbox Streaming can do is keep its own processing small, avoid unnecessary buffering, and recover quickly from loss. The overlay shows the client pipeline separately from network RTT for exactly this reason.
            </p>
          </div>
        </Card>
        <Card title="Direct vs. relayed sessions" icon="route" actions={<button className="btn sm ghost" onClick={() => navigate('settings', { section: 'network' })}>Relay settings</button>}>
          <div className="col" style={{ fontSize: 'var(--fs-13)' }}>
            <p className="muted">
              A TURN relay you control can sometimes give a better international route, but it can just as easily add latency. Arnav Xbox Streaming records the path of every session so the choice is made from measurements.
            </p>
            <div className="grid cols-2">
              <StatTile label={`Direct sessions (${relayCompare.direct.length})`} value={fmt.ms(percentile(relayCompare.direct, 50))} unit="ms median" />
              <StatTile label={`Relayed sessions (${relayCompare.relay.length})`} value={fmt.ms(percentile(relayCompare.relay, 50))} unit="ms median" />
            </div>
            {relayCompare.relay.length === 0 && <span className="faint">No relayed sessions recorded yet.</span>}
          </div>
        </Card>
      </div>
    </div>
  )
}

/** One line with Xbox Live's own service status. */
function XboxLiveStatusLine() {
  const st = useXboxStatus().data
  if (!st) return null
  return (
    <span className={`xbl-status ${st.ok ? 'ok' : 'warn'}`}>
      <span className={`dot ${st.ok ? 'ok' : 'warn'}`} />
      {st.ok ? 'Xbox Live: all services running' : `Xbox Live: problems with ${st.issues.map((i) => i.service).join(', ')}`}
    </span>
  )
}

const NAT_LABEL: Record<NatResult['kind'], string> = { open: 'Open (no NAT)', cone: 'Allows direct connections', symmetric: 'Strict (symmetric NAT)', 'udp-blocked': 'Game traffic blocked' }

/** Guided check before streaming from somewhere else: this network's NAT, the distance to Xbox and a profile. */
function AwayCheck({ past }: { past: { direct: number[]; relay: number[] } }) {
  const { probe, runProbe, account, settings, saveSettings, toast } = useStore()
  const [step, setStep] = useState(-1)
  const [result, setResult] = useState<{ nat: NatResult; advice: AwayAdvice } | null>(null)
  const steps = ['This network', 'Direct or relayed', 'Distance to Xbox']
  const run = async () => {
    setResult(null)
    setStep(0)
    let p = probe
    if (account.signedIn) p = (await runProbe(false)) ?? p
    setStep(1)
    const nat = await runNatCheck()
    setStep(2)
    await new Promise((r) => setTimeout(r, 300))
    setResult({ nat, advice: awayAdvice(nat, p?.tcpRttMedianMs ?? null, p?.connectionType === 'wifi', past) })
    setStep(3)
  }
  const recommended = result && allProfiles(settings.customProfiles).find((x) => x.id === result.advice.profileId)
  const busy = step >= 0 && step < 3
  return (
    <Card title="Playing away from home?" icon="globe" actions={<InfoTip text="Run this on the network you'll stream from (a friend's house, a hotel, another country). It asks two public STUN servers (Google and Cloudflare) how this network looks from outside, the same thing every video call does. They see this network's public address, like any website; nothing is saved or shown." />}>
      <div className="col away">
        <p className="muted" style={{ margin: 0, fontSize: 'var(--fs-13)' }}>
          Checks whether this network lets your PC reach your Xbox directly or only through Microsoft's relay, how far away Xbox is from here, and which profile to use.
        </p>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <button className="btn primary" onClick={() => void run()} disabled={busy}>
            {busy ? <span className="spinner" style={{ borderTopColor: 'var(--text-inverse)' }} /> : <Icon name="route" size={16} />} {result ? 'Check again' : 'Check this network'}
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
                {probe?.tcpRttMedianMs != null && <span className="chip static">Xbox {Math.round(probe.tcpRttMedianMs)} ms</span>}
              </span>
            </div>
            <ul>
              {result.advice.points.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            {recommended && (
              <div className="row between away-profile">
                <span>
                  Recommended profile: <strong>{recommended.name}</strong>
                  <span className="faint" style={{ display: 'block', fontSize: 12 }}>
                    {recommended.description}
                  </span>
                </span>
                {settings.activeProfileId === recommended.id ? (
                  <span className="chip static on">In use</span>
                ) : (
                  <button
                    className="btn sm primary"
                    onClick={() => void saveSettings((x) => ({ ...x, activeProfileId: recommended.id })).then(() => toast({ title: `${recommended.name} profile active`, tone: 'ok' }))}
                  >
                    Use {recommended.name}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  )
}

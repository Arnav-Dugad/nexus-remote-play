import { useEffect, useState } from 'react'
import type { ConnectedPad } from '../../../engine/input/inputManager'
import { controllerName } from '../../../engine/input/inputManager'
import { mapStandardGamepad } from '../../../engine/input/mapping'
import type { GamepadState } from '../../../engine/protocol/inputPacket'
import { ConsoleVisual, ControllerDiagram, useBrandAsset } from '../components/Artwork'
import { BUILT_IN_PROFILES } from '../../../shared/profiles'
import type { HardwareInfo, NetworkProbeResult } from '../../../shared/types'
import { Icon, NexusMark } from '../components/Icon'
import { SignInPanel } from '../components/SignIn'
import { Callout, fmt } from '../components/ui'
import { consoleTypeLabel, powerLabel, primaryConsole, useStore } from '../lib/store'

const STEPS = ['Welcome', 'Sign in', 'Consoles', 'Controller', 'Hardware', 'Network', 'Profile', 'Ready']

/** Recommends a profile from measurements: distance (latency to region), link type and decode capability. */
export function recommendProfile(probe: NetworkProbeResult | null, hw: HardwareInfo | null): { id: string; reason: string } {
  if (hw && hw.hardwareDecodeH264 === false) return { id: 'competitive', reason: 'Hardware video decoding was not detected, so the lightest pipeline is recommended.' }
  const rtt = probe?.tcpRttMedianMs ?? null
  if (rtt !== null && rtt > 60) return { id: 'long-distance', reason: `Your path to Xbox streaming servers measured ${Math.round(rtt)} ms, which suggests a long-distance link. Long Distance favours stability with adaptive buffering.` }
  if (probe?.connectionType === 'wifi' && (probe.tcpRttJitterMs ?? 0) > 8) return { id: 'long-distance', reason: 'Your Wi-Fi shows noticeable latency variation, so adaptive buffering is recommended.' }
  return { id: 'balanced', reason: 'Your connection and hardware look healthy. Balanced gives low latency with light GPU sharpening.' }
}

export function Onboarding() {
  const s = useStore()
  const [step, setStep] = useState(0)
  const [pads, setPads] = useState<ConnectedPad[]>([])
  const [padState, setPadState] = useState<GamepadState | null>(null)
  const [rec, setRec] = useState<{ id: string; reason: string } | null>(null)
  const backdrop = useBrandAsset('hero-series-x')

  useEffect(() => {
    if (step !== 3) return
    const t = setInterval(() => {
      const list = navigator.getGamepads().filter(Boolean) as Gamepad[]
      setPads(list.map((g, i) => ({ slot: i, id: g.id, name: controllerName(g.id), mapping: g.mapping, vibration: !!g.vibrationActuator, triggerRumble: false })))
      setPadState(list[0] ? mapStandardGamepad(list[0], 0, s.settings.controller) : null)
    }, 50)
    return () => clearInterval(t)
  }, [step])

  useEffect(() => {
    if (step === 5 && !s.probe && !s.probing && s.account.signedIn) void s.runProbe(false)
    if (step === 6) setRec(recommendProfile(s.probe, s.hardware))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  const finish = async (startStream: boolean) => {
    await s.saveSettings((x) => ({ ...x, onboardingComplete: true, activeProfileId: rec?.id ?? x.activeProfileId }))
    const c = primaryConsole(s.consoles, s.settings)
    if (startStream && c) s.startStream(c)
    else s.navigate('home')
  }

  const next = () => setStep((x) => Math.min(STEPS.length - 1, x + 1))
  const back = () => setStep((x) => Math.max(0, x - 1))
  const primary = primaryConsole(s.consoles, s.settings)

  return (
    <div style={{ minHeight: '100%', display: 'grid', placeItems: 'center', padding: 'var(--s10)', position: 'relative' }}>
      {backdrop && (
        <div className="onboard-bg" aria-hidden>
          <img src={backdrop} alt="" />
        </div>
      )}
      <div className="col" style={{ width: 'min(640px, 100%)', gap: 'var(--s6)' }}>
        <div className="row" style={{ gap: 6 }} aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          {STEPS.map((label, i) => (
            <div key={label} title={label} style={{ flex: 1, height: 3, borderRadius: 2, background: i <= step ? 'var(--accent)' : 'var(--surface-4)', transition: 'background var(--t-med) var(--ease)' }} />
          ))}
        </div>
        <section className="onboard-panel" style={{ padding: 'var(--s10)', minHeight: 380, display: 'flex', flexDirection: 'column', gap: 'var(--s5)', animation: 'rise 360ms var(--ease) both' }} key={step}>
          <span className="eyebrow">
            Step {step + 1} of {STEPS.length} · {STEPS[step]}
          </span>

          {step === 0 && (
            <>
              <NexusMark size={56} />
              <h1>Welcome to Arnav Xbox Streaming</h1>
              <p className="muted">A fast, independent Remote Play client for your Xbox, built for responsive play at home and across borders. Setup takes about a minute.</p>
              <Callout tone="neutral">Arnav Xbox Streaming is not affiliated with Microsoft or Xbox. It signs in with your own Microsoft account and connects only to your own consoles, the same way the official Xbox app does.</Callout>
            </>
          )}

          {step === 1 && (
            <>
              <h1>Sign in</h1>
              <p className="muted">Use the Microsoft account that is signed in on your Xbox.</p>
              {s.account.signedIn ? (
                <Callout tone="ok">Signed in as {s.account.gamertag}.</Callout>
              ) : (
                <SignInPanel onDone={next} />
              )}
            </>
          )}

          {step === 2 && (
            <>
              <h1>Your consoles</h1>
              {!s.account.signedIn ? (
                <Callout tone="warn">Sign in first to find your consoles.</Callout>
              ) : s.consolesLoading ? (
                <div className="row muted">
                  <span className="spinner" /> Searching…
                </div>
              ) : s.consoles.length ? (
                <div className="col">
                  {s.consoles.map((c) => {
                    const p = powerLabel(c.powerState)
                    return (
                      <div key={c.serverId} className="row between card" style={{ padding: 'var(--s4)' }}>
                        <span className="row">
                          <ConsoleVisual consoleType={c.consoleType} on={c.powerState === 'On'} size={56} glow={false} />
                          <span className="col" style={{ gap: 0 }}>
                            <strong>{c.name}</strong>
                            <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>{consoleTypeLabel(c.consoleType)}</span>
                          </span>
                        </span>
                        <span className={`badge ${p.tone}`}>{p.label}</span>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <Callout tone="warn">{s.consolesError ?? 'No consoles found. On your Xbox, enable Settings › Devices & connections › Remote features, then refresh.'}</Callout>
              )}
              <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => void s.refreshConsoles(true)} disabled={!s.account.signedIn}>
                <Icon name="refresh" size={16} /> Refresh
              </button>
            </>
          )}

          {step === 3 && (
            <>
              <h1>Controller</h1>
              <p className="muted">Connect a controller by USB, Bluetooth or the Xbox Wireless Adapter, then press any button.</p>
              <div style={{ display: 'grid', placeItems: 'center' }}>
                <ControllerDiagram state={padState} width={380} />
              </div>
              {pads.length ? (
                pads.map((p) => (
                  <Callout key={p.id} tone="ok">
                    {p.name} detected{p.vibration ? ' · vibration supported' : ''}.
                  </Callout>
                ))
              ) : (
                <div className="row muted">
                  <span className="spinner" /> Waiting for a button press…
                </div>
              )}
              <span className="faint" style={{ fontSize: 'var(--fs-13)' }}>No controller? You can enable keyboard & mouse later in Settings › Controller.</span>
            </>
          )}

          {step === 4 && (
            <>
              <h1>Hardware</h1>
              {!s.hardware ? (
                <div className="row muted">
                  <span className="spinner" /> Detecting…
                </div>
              ) : (
                <div className="col" style={{ gap: 'var(--s2)' }}>
                  {s.hardware.gpus.map((g) => (
                    <div key={g.device} className="row between">
                      <span>{g.device}</span>
                      <span className={`badge ${g.active ? 'ok' : ''}`}>{g.active ? 'Used for streaming' : 'Available'}</span>
                    </div>
                  ))}
                  <div className="row between">
                    <span>Hardware video decoding</span>
                    <span className={`badge ${s.hardware.hardwareDecodeH264 ? 'ok' : 'warn'}`}>{s.hardware.hardwareDecodeH264 ? 'Enabled' : 'Not detected'}</span>
                  </div>
                  {s.hardware.displays
                    .filter((d) => d.primary)
                    .map((d) => (
                      <div key="d" className="row between">
                        <span>Display</span>
                        <span className="muted">
                          {d.width}×{d.height} at {d.refreshHz} Hz
                        </span>
                      </div>
                    ))}
                  <div className="row between">
                    <span>Processor</span>
                    <span className="muted">{s.hardware.cpuModel}</span>
                  </div>
                </div>
              )}
            </>
          )}

          {step === 5 && (
            <>
              <h1>Network check</h1>
              {s.probing ? (
                <div className="row muted">
                  <span className="spinner" /> Measuring your connection to Xbox streaming servers…
                </div>
              ) : s.probe ? (
                <div className="col" style={{ gap: 'var(--s2)' }}>
                  <div className="row between">
                    <span>Connection</span>
                    <span className="muted">{s.probe.connectionType === 'wifi' ? `Wi-Fi ${s.probe.wifi?.band ?? ''} (${s.probe.wifi?.signalPct ?? '—'}%)` : s.probe.connectionType === 'ethernet' ? 'Ethernet' : 'Unknown'}</span>
                  </div>
                  <div className="row between">
                    <span>Latency to streaming region</span>
                    <span className="muted num">{fmt.ms(s.probe.tcpRttMedianMs)} ms</span>
                  </div>
                  <div className="row between">
                    <span>Variation</span>
                    <span className="muted num">{fmt.ms(s.probe.tcpRttJitterMs, 1)} ms</span>
                  </div>
                  <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>Latency to your console is measured during streaming and shown in the overlay.</span>
                </div>
              ) : (
                <Callout tone="warn">Sign in to run the network check.</Callout>
              )}
            </>
          )}

          {step === 6 && rec && (
            <>
              <h1>Recommended profile</h1>
              <p className="muted">{rec.reason}</p>
              <div className="grid cols-2" style={{ gap: 'var(--s2)' }}>
                {BUILT_IN_PROFILES.map((p) => (
                  <button key={p.id} className="card" style={{ textAlign: 'left', padding: 'var(--s4)', cursor: 'pointer', color: 'inherit', borderColor: rec.id === p.id ? 'var(--accent-line)' : undefined, background: rec.id === p.id ? 'var(--surface-2)' : undefined }} onClick={() => setRec({ ...rec, id: p.id })}>
                    <strong>{p.name}</strong>
                    <div className="faint" style={{ fontSize: 'var(--fs-12)' }}>{p.description}</div>
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 7 && (
            <>
              <h1>You're ready</h1>
              <p className="muted">
                {primary ? `Start your first session with ${primary.name}.` : 'Head to Home to start streaming once a console is available.'} While streaming, move the mouse to reveal controls, and press <span className="kbd">Ctrl</span> <span className="kbd">Shift</span> <span className="kbd">S</span> for performance statistics.
              </p>
            </>
          )}

          <div className="row" style={{ marginTop: 'auto', justifyContent: 'space-between' }}>
            <button className="btn ghost" onClick={back} disabled={step === 0}>
              Back
            </button>
            {step < STEPS.length - 1 ? (
              <div className="row">
                {step > 0 && step < 6 && (
                  <button className="btn ghost" onClick={next}>
                    Skip
                  </button>
                )}
                <button className="btn primary" onClick={next} autoFocus>
                  Continue <Icon name="chevronRight" size={16} />
                </button>
              </div>
            ) : (
              <div className="row">
                <button className="btn" onClick={() => void finish(false)}>
                  Go to Home
                </button>
                <button className="btn primary" disabled={!primary} onClick={() => void finish(true)}>
                  <Icon name="play" size={16} /> Start first session
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { listAudioDevices } from '../../../engine/audio/audioController'
import type { ConnectedPad } from '../../../engine/input/inputManager'
import { StreamSession, type SessionState } from '../../../engine/streamSession'
import { allProfiles } from '../../../shared/profiles'
import type { AdaptiveDecision, UserFacingError } from '../../../shared/types'
import { ConsoleVisual } from '../components/Artwork'
import { Icon, type IconName } from '../components/Icon'
import { PerformanceOverlay } from '../components/PerformanceOverlay'
import { Callout, Modal, Select, Slider, Switch } from '../components/ui'
import { ipcTransport, nx, uiLog } from '../lib/bridge'
import { useStore } from '../lib/store'

const STEPS: { state: SessionState; label: string }[] = [
  { state: 'starting', label: 'Contacting Xbox Live' },
  { state: 'provisioning', label: 'Waking and preparing the console' },
  { state: 'negotiating', label: 'Negotiating stream' },
  { state: 'connecting', label: 'Connecting to the console' }
]
const log = uiLog('stream')

export function StreamScreen() {
  const store = useStore()
  const { streamTarget, settings, profile, navigate } = store
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!streamTarget) navigate('home')
  }, [streamTarget, navigate])
  if (!streamTarget) return null
  return <StreamView key={`${streamTarget.serverId}:${attempt}`} onRetry={() => setAttempt((a) => a + 1)} consoleId={streamTarget.serverId} consoleName={streamTarget.name} settingsKey={settings.activeProfileId + profile.id} />
}

function StreamView({ consoleId, consoleName, onRetry }: { consoleId: string; consoleName: string; settingsKey: string; onRetry: () => void }) {
  const store = useStore()
  const { settings, profile, hardware, probe, toast, navigate, saveSettings, refreshHistory } = store
  const container = useRef<HTMLDivElement>(null)
  const sessionRef = useRef<StreamSession | null>(null)
  const [session, setSession] = useState<StreamSession | null>(null)
  const [state, setState] = useState<SessionState>('idle')
  const [detail, setDetail] = useState<string | undefined>()
  const [error, setError] = useState<UserFacingError | null>(null)
  const [toolbar, setToolbar] = useState(true)
  const [panel, setPanel] = useState<'audio' | 'controller' | 'quality' | null>(null)
  const [pads, setPads] = useState<ConnectedPad[]>([])
  const [dialog, setDialog] = useState<{ id: string; title: string; text: string; buttons: string[] } | null>(null)
  const [suggestion, setSuggestion] = useState<AdaptiveDecision | null>(null)
  const [needsReconnect, setNeedsReconnect] = useState(false)
  const [mic, setMic] = useState(false)
  const [compare, setCompare] = useState(false)
  const [title, setTitle] = useState<string | null>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastProfile = useRef(profile.settings)

  // ----- session lifecycle -----
  useEffect(() => {
    const el = container.current
    if (!el) return
    const primary = hardware?.displays.find((d) => d.primary)
    const s = new StreamSession(el, {
      transport: ipcTransport,
      log: (level, m) => nx().logs.write(level, 'engine', m),
      serverId: consoleId,
      consoleName,
      profileId: profile.id,
      locale: settings.locale,
      profile: profile.settings,
      controller: settings.controller,
      audio: settings.audio,
      network: settings.network,
      autoReconnect: settings.autoReconnect,
      maxReconnectAttempts: settings.maxReconnectAttempts,
      connectionType: probe?.connectionType ?? 'unknown',
      displayHz: primary?.refreshHz ?? 60
    })
    sessionRef.current = s
    setSession(s)
    const offs = [
      s.on('state', (e) => {
        setState(e.state)
        setDetail(e.detail)
      }),
      s.on('error', setError),
      s.on('pads', setPads),
      s.on('dialog', setDialog),
      s.on('warning', (m) => toast({ title: m, tone: 'warn' })),
      s.on('title', (t) => setTitle(t.name ?? null)),
      s.on('decision', (d) => {
        if (d.action === 'suggest-tier') setSuggestion(d)
        else if (d.action !== 'keyframe' || d.explanation.startsWith('No new video')) toast({ title: `NEXUS Adaptive · ${d.action === 'recovered' ? 'Recovered' : d.action === 'detected' ? 'Condition detected' : 'Adjusted'}`, body: d.explanation, tone: d.action === 'recovered' ? 'ok' : 'info' })
      })
    ]
    if (settings.display.startFullscreen) void nx().app.setFullscreen(true)
    void s.start()
    const offPower = nx().app.onPowerEvent((e) => void s.handlePowerEvent(e))
    return () => {
      offs.forEach((o) => o())
      offPower()
      void (async () => {
        if (s.state !== 'ended' && s.state !== 'failed') await s.stop('user')
        if (s.hasData()) {
          await nx().session.record(s.buildRecord())
          void refreshHistory()
        }
        s.destroy()
      })()
      sessionRef.current = null
      void nx().app.setFullscreen(false)
    }
    // Session is created once per mount; live settings are applied by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Live-apply profile / controller / audio changes.
  useEffect(() => {
    const s = sessionRef.current
    if (!s || lastProfile.current === profile.settings) return
    lastProfile.current = profile.settings
    void s.applyProfile(profile.settings).then((reconnect) => setNeedsReconnect(reconnect))
  }, [profile.settings])
  useEffect(() => sessionRef.current?.setControllerConfig(settings.controller), [settings.controller])
  useEffect(() => sessionRef.current?.setAudioConfig(settings.audio), [settings.audio])
  useEffect(() => session?.renderer.setCompareSplit(compare ? 0.5 : -1), [compare, session])

  // ----- toolbar auto-hide -----
  const poke = useCallback(() => {
    setToolbar(true)
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => setToolbar(false), settings.display.hideToolbarAfterMs)
  }, [settings.display.hideToolbarAfterMs])
  useEffect(() => {
    poke()
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current)
    }
  }, [poke])

  const disconnect = useCallback(() => {
    navigate('home')
  }, [navigate])

  const screenshot = useCallback(async () => {
    const s = sessionRef.current
    if (!s) return
    try {
      const b64 = await s.renderer.screenshot()
      const r = await nx().app.saveScreenshot(b64)
      toast(r.ok ? { title: 'Screenshot saved', body: r.value, tone: 'ok' } : { title: 'Screenshot failed', body: r.error.message, tone: 'danger' })
    } catch (e) {
      toast({ title: 'Screenshot failed', body: (e as Error).message, tone: 'danger' })
    }
  }, [toast])

  const cycleOverlay = useCallback(() => {
    const order = ['off', 'minimal', 'detailed', 'engineering'] as const
    const next = order[(order.indexOf(settings.display.overlayLevel) + 1) % order.length]
    void saveSettings((x) => ({ ...x, display: { ...x.display, overlayLevel: next } }))
  }, [settings.display.overlayLevel, saveSettings])

  const toggleFullscreen = useCallback(() => void nx().app.setFullscreen(!store.fullscreen), [store.fullscreen])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F11') {
        e.preventDefault()
        toggleFullscreen()
      } else if (e.ctrlKey && e.shiftKey && e.code === 'KeyS') cycleOverlay()
      else if (e.ctrlKey && e.shiftKey && e.code === 'KeyQ') disconnect()
      else if (e.ctrlKey && e.shiftKey && e.code === 'KeyP') void screenshot()
      else if (e.ctrlKey && e.shiftKey && e.code === 'KeyK') sessionRef.current?.requestKeyframe()
      else if (e.ctrlKey && e.shiftKey && e.code === 'KeyM') void saveSettings((x) => ({ ...x, audio: { ...x.audio, muted: !x.audio.muted } }))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleFullscreen, cycleOverlay, disconnect, screenshot, saveSettings])

  const connecting = !['streaming', 'failed', 'ended'].includes(state)
  const stepIndex = STEPS.findIndex((s) => s.state === state)
  const streaming = state === 'streaming'

  const toggleMic = async () => {
    const s = sessionRef.current
    if (!s) return
    const on = await s.audio.setMicrophone(!mic, settings.audio.inputDeviceId)
    setMic(on)
    log.info(`microphone ${on ? 'on' : 'off'}`)
  }

  const TB = ({ icon, label, onClick, active, shortcut }: { icon: IconName; label: string; onClick: () => void; active?: boolean; shortcut?: string }) => (
    <button className="btn icon ghost" aria-label={label} title={shortcut ? `${label} (${shortcut})` : label} onClick={onClick} style={{ color: active ? 'var(--accent)' : 'var(--text-1)' }} aria-pressed={active}>
      <Icon name={icon} />
    </button>
  )

  return (
    <div
      onMouseMove={poke}
      style={{ position: 'absolute', inset: 0, background: '#000', cursor: streaming && !toolbar && !panel ? 'none' : 'default', overflow: 'hidden' }}
    >
      <div ref={container} style={{ position: 'absolute', inset: 0 }} />

      {session && streaming && (
        <PerformanceOverlay
          session={session}
          level={settings.display.overlayLevel}
          position={settings.display.overlayPosition}
          scale={settings.display.overlayScale}
          opacity={settings.display.overlayOpacity}
          onMove={(p) => void saveSettings((x) => ({ ...x, display: { ...x.display, overlayPosition: p } }))}
        />
      )}

      {/* Connection progress */}
      {connecting && !error && (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'radial-gradient(800px 400px at 50% 40%, rgba(47,184,114,0.08), transparent 70%), var(--bg-0)' }}>
          <div className="col" style={{ alignItems: 'center', gap: 'var(--s6)', width: 440 }}>
            <div style={{ position: 'relative', width: 220, height: 220, display: 'grid', placeItems: 'center' }}>
              <span className="pulse-ring" />
              <span className="pulse-ring delay" />
              <ConsoleVisual consoleType={store.streamTarget?.consoleType ?? 'XboxSeriesX'} on={state !== 'starting'} size={200} />
            </div>
            <div className="col" style={{ alignItems: 'center', gap: 'var(--s1)' }}>
              <h2>{state === 'reconnecting' ? 'Reconnecting…' : `Connecting to ${consoleName}`}</h2>
              <span className="muted">{state === 'reconnecting' ? detail : `${profile.name} profile · ${profile.settings.resolution === '1080p-hq' ? '1080p HQ' : profile.settings.resolution} requested`}</span>
            </div>
            {state !== 'reconnecting' && (
              <div className="col" style={{ width: '100%', gap: 'var(--s2)' }}>
                {STEPS.map((st, i) => (
                  <div key={st.state} className="row" style={{ color: i < stepIndex ? 'var(--text-2)' : i === stepIndex ? 'var(--text-1)' : 'var(--text-3)', fontSize: 'var(--fs-13)' }}>
                    {i < stepIndex ? <Icon name="check" size={16} style={{ color: 'var(--ok)' }} /> : i === stepIndex ? <span className="spinner" style={{ width: 16, height: 16 }} /> : <span style={{ width: 16, height: 16, borderRadius: '50%', border: '1px solid var(--border-strong)', display: 'inline-block' }} />}
                    {st.label}
                  </div>
                ))}
              </div>
            )}
            <button className="btn ghost" onClick={disconnect}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'var(--bg-0)' }}>
          <div className="card col" style={{ width: 520, gap: 'var(--s4)', padding: 'var(--s8)' }}>
            <Icon name="alert" size={28} style={{ color: 'var(--danger)' }} />
            <h2>{error.title}</h2>
            <p className="muted">{error.message}</p>
            {error.actions.length > 0 && (
              <ul className="muted" style={{ margin: 0, paddingLeft: 'var(--s5)', fontSize: 'var(--fs-13)' }}>
                {error.actions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            )}
            <span className="faint mono">Code: {error.code}</span>
            <div className="row">
              <button className="btn primary" onClick={onRetry} autoFocus>
                <Icon name="refresh" size={16} /> Try again
              </button>
              <button className="btn" onClick={() => navigate('network')}>
                Network Lab
              </button>
              <button className="btn ghost" onClick={disconnect}>
                Back to Home
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Banners */}
      {streaming && (suggestion || needsReconnect) && (
        <div style={{ position: 'absolute', top: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 25, width: 'min(640px, 90%)' }}>
          <div className="toast" style={{ alignItems: 'center' }}>
            <Icon name="sparkle" size={16} style={{ color: 'var(--accent)' }} />
            <div style={{ flex: 1 }}>
              <strong>{needsReconnect ? 'Reconnect to apply' : 'NEXUS Adaptive recommendation'}</strong>
              <span className="muted">{needsReconnect ? 'Resolution, codec and bitrate changes take effect on a new session.' : suggestion?.explanation}</span>
            </div>
            <button className="btn sm primary" onClick={onRetry}>
              Reconnect
            </button>
            <button className="btn icon sm ghost" aria-label="Dismiss" onClick={() => (needsReconnect ? setNeedsReconnect(false) : setSuggestion(null))}>
              <Icon name="close" size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Toolbar */}
      {!connecting && !error && (
        <div
          role="toolbar"
          aria-label="Stream controls"
          onMouseEnter={() => hideTimer.current && clearTimeout(hideTimer.current)}
          style={{
            position: 'absolute',
            bottom: 24,
            left: '50%',
            transform: `translate(-50%, ${toolbar || panel ? 0 : 24}px)`,
            opacity: toolbar || panel ? 1 : 0,
            pointerEvents: toolbar || panel ? 'auto' : 'none',
            transition: 'opacity var(--t-med) var(--ease), transform var(--t-med) var(--ease)',
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            padding: 6,
            borderRadius: 14,
            background: 'rgba(14,17,18,0.88)',
            border: '1px solid rgba(255,255,255,0.08)',
            boxShadow: 'var(--shadow-2)',
            backdropFilter: 'blur(12px)',
            zIndex: 30
          }}
        >
          <span style={{ padding: '0 10px', fontSize: 'var(--fs-12)', color: 'var(--text-2)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            <span className="dot ok" style={{ display: 'inline-block', marginRight: 8, verticalAlign: 'middle' }} />
            {title ?? consoleName}
          </span>
          <TB icon={store.fullscreen ? 'exitFullscreen' : 'fullscreen'} label={store.fullscreen ? 'Exit fullscreen' : 'Fullscreen'} shortcut="F11" onClick={toggleFullscreen} />
          <TB icon={settings.audio.muted ? 'mute' : 'volume'} label="Audio" shortcut="Ctrl+Shift+M" active={panel === 'audio'} onClick={() => setPanel(panel === 'audio' ? null : 'audio')} />
          {settings.experimental.microphone && <TB icon={mic ? 'mic' : 'micOff'} label={mic ? 'Microphone on (experimental)' : 'Microphone off (experimental)'} active={mic} onClick={() => void toggleMic()} />}
          <TB icon="gamepad" label="Controllers" active={panel === 'controller'} onClick={() => setPanel(panel === 'controller' ? null : 'controller')} />
          <TB icon="sliders" label="Stream settings" active={panel === 'quality'} onClick={() => setPanel(panel === 'quality' ? null : 'quality')} />
          <TB icon="chart" label={`Statistics: ${settings.display.overlayLevel}`} shortcut="Ctrl+Shift+S" active={settings.display.overlayLevel !== 'off'} onClick={cycleOverlay} />
          <TB icon="camera" label="Screenshot" shortcut="Ctrl+Shift+P" onClick={() => void screenshot()} />
          <div style={{ width: 1, height: 22, background: 'rgba(255,255,255,0.1)', margin: '0 4px' }} />
          <button className="btn sm danger" onClick={disconnect} title="Disconnect (Ctrl+Shift+Q)" style={{ height: 36 }}>
            <Icon name="disconnect" size={16} /> Disconnect
          </button>
        </div>
      )}

      {panel && !connecting && (
        <div style={{ position: 'absolute', bottom: 84, left: '50%', transform: 'translateX(-50%)', zIndex: 31, width: 380 }} className="card" onMouseEnter={() => hideTimer.current && clearTimeout(hideTimer.current)}>
          {panel === 'audio' && <AudioPanel />}
          {panel === 'controller' && <ControllerPanel pads={pads} onTest={(slot) => session?.input.testRumble(slot)} />}
          {panel === 'quality' && <QualityPanel compare={compare} setCompare={setCompare} />}
        </div>
      )}

      {dialog && (
        <Modal
          title={dialog.title}
          actions={dialog.buttons.map((b, i) => (
            <button
              key={b}
              className={`btn ${i === 0 ? 'primary' : ''}`}
              onClick={() => {
                session?.answerDialog(dialog.id, i)
                setDialog(null)
              }}
            >
              {b}
            </button>
          ))}
        >
          <p>{dialog.text}</p>
        </Modal>
      )}
    </div>
  )
}

function AudioPanel() {
  const { settings, saveSettings } = useStore()
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([])
  useEffect(() => {
    void listAudioDevices().then((d) => setOutputs(d.outputs))
  }, [])
  const a = settings.audio
  return (
    <div className="col">
      <div className="row between">
        <h3>Audio</h3>
        <Switch label="Mute" checked={!a.muted} onChange={(v) => void saveSettings((x) => ({ ...x, audio: { ...x.audio, muted: !v } }))} />
      </div>
      <Slider label="Volume" value={a.volume} min={0} max={1} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => void saveSettings((x) => ({ ...x, audio: { ...x.audio, volume: v } }))} />
      <Select
        label="Output device"
        value={a.outputDeviceId}
        options={[{ value: '', label: 'System default' }, ...outputs.filter((o) => o.deviceId !== 'default').map((o) => ({ value: o.deviceId, label: o.label || 'Audio device' }))]}
        onChange={(v) => void saveSettings((x) => ({ ...x, audio: { ...x.audio, outputDeviceId: v } }))}
      />
    </div>
  )
}

function ControllerPanel({ pads, onTest }: { pads: ConnectedPad[]; onTest: (slot: number) => void }) {
  const { settings, saveSettings } = useStore()
  return (
    <div className="col">
      <h3>Controllers</h3>
      {pads.length === 0 ? (
        <Callout tone="neutral">No controller detected yet. Press any button on a connected controller.</Callout>
      ) : (
        pads.map((p) => (
          <div key={p.slot} className="row between">
            <span>
              <span className="badge" style={{ marginRight: 8 }}>
                P{p.slot + 1}
              </span>
              {p.name}
            </span>
            {p.vibration && (
              <button className="btn sm ghost" onClick={() => onTest(p.slot)}>
                Test rumble
              </button>
            )}
          </div>
        ))
      )}
      <div className="row between">
        <span>Keyboard & mouse</span>
        <Switch label="Keyboard and mouse" checked={settings.controller.keyboardMouse} onChange={(v) => void saveSettings((x) => ({ ...x, controller: { ...x.controller, keyboardMouse: v } }))} />
      </div>
      <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>
        Hold View + Menu for {(settings.controller.guideChordMs / 1000).toFixed(1)} s to press the Xbox button. Click the stream to capture the mouse; press Esc to release it.
      </span>
    </div>
  )
}

function QualityPanel({ compare, setCompare }: { compare: boolean; setCompare: (v: boolean) => void }) {
  const { settings, saveSettings, profile } = useStore()
  return (
    <div className="col">
      <h3>Stream settings</h3>
      <Select
        label="Profile"
        value={profile.id}
        options={allProfiles(settings.customProfiles).map((p) => ({ value: p.id, label: p.name }))}
        onChange={(v) => void saveSettings((x) => ({ ...x, activeProfileId: v }))}
      />
      <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>{profile.description}</span>
      <div className="row between">
        <span>Before / after split</span>
        <Switch label="Before and after comparison" checked={compare} disabled={profile.settings.renderMode !== 'enhanced'} onChange={setCompare} />
      </div>
      {profile.settings.renderMode !== 'enhanced' && <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>Comparison needs a profile with GPU enhancement.</span>}
    </div>
  )
}

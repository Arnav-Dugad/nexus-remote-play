import { useEffect, useRef, useState } from 'react'
import { listAudioDevices } from '../../../engine/audio/audioController'
import { InputManager, type ConnectedPad } from '../../../engine/input/inputManager'
import { ButtonBit, type GamepadState } from '../../../engine/protocol/inputPacket'
import { allProfiles, BUILT_IN_PROFILES, parseProfileImport, serializeProfile, slug } from '../../../shared/profiles'
import { DEFAULT_BUTTON_MAP, DEFAULT_CONTROLLER, DEFAULT_KEY_MAP, DEFAULT_MOUSE_MAP, KEY_TARGETS, MOUSE_INPUTS, MOUSE_TARGETS, XBOX_BUTTONS } from '../../../shared/settings'
import type { LogEntryForUi, Settings, StreamProfile, StreamProfileSettings, BackupSummary } from '../../../shared/types'
import { Icon, type IconName } from '../components/Icon'
import { ControllerDiagram } from '../components/Artwork'
import { keyLabel, MOUSE_LABEL, TARGET_LABEL } from '../components/KeyGuide'
import { SignInPanel } from '../components/SignIn'
import { Callout, Card, Field, InfoTip, Modal, Segmented, Select, Slider, Switch } from '../components/ui'
import { nx } from '../lib/bridge'
import { useStore } from '../lib/store'
import { useProfile } from '../lib/xbl'
import { openReportProblem } from '../components/ReportProblem'
import { PhoneCompanionField } from '../components/PhoneCompanion'
import { accentPalette } from '../lib/accent'

const SECTIONS: { id: string; label: string; icon: IconName }[] = [
  { id: 'account', label: 'Account', icon: 'user' },
  { id: 'general', label: 'General', icon: 'settings' },
  { id: 'streaming', label: 'Streaming', icon: 'bolt' },
  { id: 'graphics', label: 'Graphics', icon: 'monitor' },
  { id: 'network', label: 'Network', icon: 'globe' },
  { id: 'controller', label: 'Controller', icon: 'gamepad' },
  { id: 'audio', label: 'Audio', icon: 'volume' },
  { id: 'display', label: 'Display', icon: 'layers' },
  { id: 'accessibility', label: 'Accessibility', icon: 'eye' },
  { id: 'transfer', label: 'Other PCs', icon: 'upload' },
  { id: 'privacy', label: 'Privacy', icon: 'shield' },
  { id: 'advanced', label: 'Advanced', icon: 'cpu' },
  { id: 'updates', label: 'Updates', icon: 'download' },
  { id: 'about', label: 'About', icon: 'info' }
]

type Save = (fn: (s: Settings) => Settings) => Promise<Settings>

export function SettingsScreen() {
  const { settingsSection, navigate } = useStore()
  const [query, setQuery] = useState('')
  const body = useRef<HTMLDivElement>(null)
  const active = SECTIONS.some((s) => s.id === settingsSection) ? settingsSection : 'general'

  // Search filters fields across every section.
  useEffect(() => {
    const root = body.current
    if (!root) return
    const q = query.trim().toLowerCase()
    root.querySelectorAll<HTMLElement>('[data-section]').forEach((sec) => {
      let any = false
      sec.querySelectorAll<HTMLElement>('.field').forEach((f) => {
        const hit = !q || (f.dataset.search ?? f.textContent ?? '').toLowerCase().includes(q) || (f.textContent ?? '').toLowerCase().includes(q)
        f.style.display = hit ? '' : 'none'
        any ||= hit
      })
      const titleHit = q && (sec.dataset.section ?? '').includes(q)
      sec.style.display = !q || any || titleHit ? '' : 'none'
      if (titleHit) sec.querySelectorAll<HTMLElement>('.field').forEach((f) => (f.style.display = ''))
    })
  }, [query, active])

  return (
    <div className="page" style={{ maxWidth: 1180 }}>
      <div className="page-header">
        <div>
          <h1>Settings</h1>
        </div>
        <div className="row" style={{ position: 'relative' }}>
          <Icon name="search" size={16} style={{ position: 'absolute', left: 10, color: 'var(--text-3)' }} />
          <input className="input" style={{ paddingLeft: 34, width: 280 }} placeholder="Search settings" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search settings" />
        </div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '200px minmax(0, 1fr)', alignItems: 'start' }}>
        <nav className="col settings-nav" style={{ gap: 2, position: 'sticky', top: 0 }} aria-label="Settings sections">
          {SECTIONS.map((s) => (
            <button key={s.id} className="nav-item" style={{ height: 36 }} aria-current={!query && active === s.id ? 'page' : undefined} onClick={() => (setQuery(''), navigate('settings', { section: s.id }))}>
              <Icon name={s.icon} size={16} />
              {s.label}
            </button>
          ))}
        </nav>
        <div ref={body} className="col" style={{ gap: 'var(--s4)' }}>
          {SECTIONS.filter((s) => query || s.id === active).map((s) => (
            <div key={s.id} data-section={s.id}>
              <SectionBody id={s.id} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function SectionBody({ id }: { id: string }) {
  switch (id) {
    case 'account':
      return <AccountSection />
    case 'general':
      return <GeneralSection />
    case 'streaming':
      return <StreamingSection />
    case 'graphics':
      return <GraphicsSection />
    case 'network':
      return <NetworkSection />
    case 'controller':
      return <ControllerSection />
    case 'audio':
      return <AudioSection />
    case 'display':
      return <DisplaySection />
    case 'accessibility':
      return <AccessibilitySection />
    case 'transfer':
      return <TransferSection />
    case 'privacy':
      return <PrivacySection />
    case 'advanced':
      return <AdvancedSection />
    case 'updates':
      return <UpdatesSection />
    default:
      return <AboutSection />
  }
}

function AccountSection() {
  const { account } = useStore()
  const [confirm, setConfirm] = useState(false)
  return (
    <Card title="Account" icon="user">
      {account.signedIn ? (
        <>
          <Field title={account.gamertag ?? 'Signed in'} description={`Signed in with ${account.method === 'device-code' ? 'a sign-in code' : 'Microsoft sign-in'}. Tokens are encrypted with Windows DPAPI.`}>
            <button className="btn danger" onClick={() => setConfirm(true)}>
              <Icon name="logout" size={16} /> Sign out
            </button>
          </Field>
          {confirm && (
            <Modal
              title="Sign out?"
              onClose={() => setConfirm(false)}
              actions={
                <>
                  <button className="btn ghost" onClick={() => setConfirm(false)}>
                    Cancel
                  </button>
                  <button className="btn primary" onClick={() => void nx().auth.signOut().then(() => setConfirm(false))}>
                    Sign out
                  </button>
                </>
              }
            >
              <p>Your saved sign-in is deleted from this PC. Settings and profiles are kept.</p>
            </Modal>
          )}
        </>
      ) : (
        <SignInPanel />
      )}
    </Card>
  )
}

function GeneralSection() {
  const { settings, saveSettings } = useStore()
  return (
    <Card title="General" icon="settings">
      <Field title="Record that (F6)" description="Keeps the last 30 to 60 seconds of every stream ready, so you can save a great moment after it happens. Uses your GPU's video encoder continuously; turn off on slower PCs.">
        <Switch label="Record that" checked={settings.replayBuffer} onChange={(v) => void saveSettings((x) => ({ ...x, replayBuffer: v }))} />
      </Field>
      <Field title="Game network mode" description="While you stream: Wi-Fi switches to Windows' streaming mode with background scanning paused (fewer lag spikes), Windows power mode goes to Best performance and the app gets priority. Everything is put back when the stream ends.">
        <Switch label="Game network mode" checked={settings.gameNetworkMode} onChange={(v) => void saveSettings((x) => ({ ...x, gameNetworkMode: v }))} />
      </Field>
      <Field title="Friend notifications" description="A Windows notification when a friend comes online or starts a game, checked every two minutes. Never while you're streaming, and not while the app is in front. Select one to see that friend.">
        <Segmented
          label="Friend notifications"
          value={settings.friendAlerts}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'favorites', label: 'Favorites' },
            { value: 'all', label: 'All friends' }
          ]}
          onChange={(v) => void saveSettings((x) => ({ ...x, friendAlerts: v }))}
        />
      </Field>
      <Field title="Keep running in the background" description="Closing the window keeps the app in the notification area, so friend notifications keep coming. Open it from the icon there, or right-click the icon to quit.">
        <Switch label="Keep running in the background" checked={settings.keepRunning} onChange={(v) => void saveSettings((x) => ({ ...x, keepRunning: v, startWithWindows: v ? x.startWithWindows : false }))} />
      </Field>
      <Field title="Start with Windows" description={settings.keepRunning ? 'Starts quietly in the notification area when you sign in to Windows.' : 'Turn on "Keep running in the background" first.'}>
        <Switch label="Start with Windows" checked={settings.startWithWindows} disabled={!settings.keepRunning} onChange={(v) => void saveSettings((x) => ({ ...x, startWithWindows: v }))} />
      </Field>
      <Field title="Automatic reconnection" description="Reconnect automatically when the network drops">
        <Switch label="Automatic reconnection" checked={settings.autoReconnect} onChange={(v) => void saveSettings((x) => ({ ...x, autoReconnect: v }))} />
      </Field>
      <PhoneCompanionField />
      <Field title="Fix low-resolution starts" description="If your console starts a stream at 720p while your connection is fine, start a fresh stream once to get 1080p">
        <Switch label="Fix low-resolution starts" checked={settings.retryLowStart} onChange={(v) => void saveSettings((x) => ({ ...x, retryLowStart: v }))} />
      </Field>
      <Field title="Console language" description="Locale requested for the streaming session">
        <Select
          label="Console language"
          value={settings.locale}
          options={['en-US', 'en-GB', 'en-IN', 'ar-SA', 'hi-IN', 'fr-FR', 'de-DE', 'es-ES', 'ja-JP'].map((l) => ({ value: l, label: l }))}
          onChange={(v) => void saveSettings((x) => ({ ...x, locale: v }))}
        />
      </Field>
      <Field title="Run setup again" description="Repeat the first-launch walkthrough">
        <button className="btn" onClick={() => void saveSettings((x) => ({ ...x, onboardingComplete: false })).then(() => location.reload())}>
          Start setup
        </button>
      </Field>
    </Card>
  )
}

function ProfileEditor({ p, save }: { p: StreamProfile; save: Save }) {
  const disabled = p.builtIn
  const set = <K extends keyof StreamProfileSettings>(k: K, v: StreamProfileSettings[K]) =>
    void save((x) => ({ ...x, customProfiles: x.customProfiles.map((c) => (c.id === p.id ? { ...c, settings: { ...c.settings, [k]: v } } : c)) }))
  const s = p.settings
  return (
    <fieldset disabled={disabled} style={{ border: 0, padding: 0, margin: 0, opacity: disabled ? 0.75 : 1 }}>
      <Field title="Requested resolution" description="The console makes the final choice. The overlay always shows the measured stream resolution.">
        <Segmented label="Requested resolution" value={s.resolution} options={[{ value: '720p', label: '720p' }, { value: '1080p', label: '1080p' }, { value: '1080p-hq', label: '1080p HQ' }]} onChange={(v) => set('resolution', v)} />
      </Field>
      <Field title="Codec preference" description="Only codecs both sides support are negotiated">
        <Select label="Codec preference" value={s.codec} options={[{ value: 'auto', label: 'Automatic (H.264 Main)' }, { value: 'h264-high', label: 'H.264 High' }, { value: 'h264-main', label: 'H.264 Main' }, { value: 'h264-baseline', label: 'H.264 Baseline' }, { value: 'hevc', label: 'HEVC if offered' }]} onChange={(v) => set('codec', v)} />
      </Field>
      <Field title="Maximum bitrate" description="Advisory ceiling sent to the console; 0 lets it decide">
        <Slider label="Maximum bitrate" value={s.maxBitrateKbps / 1000} min={0} max={60} step={1} format={(v) => (v === 0 ? 'Auto' : `${v} Mb/s`)} onChange={(v) => set('maxBitrateKbps', Math.round(v) * 1000)} />
      </Field>
      <Field title="Jitter buffer minimum" description="Lower is more responsive; higher survives jittery links">
        <Slider label="Jitter buffer minimum" value={s.jitterBufferTargetMs ?? 0} min={0} max={100} step={1} format={(v) => `${v} ms`} onChange={(v) => set('jitterBufferTargetMs', Math.round(v))} />
      </Field>
      <Field title="Adaptive jitter buffer" description="Let Adaptive Engine raise and lower the buffer from measurements">
        <Switch label="Adaptive jitter buffer" checked={s.adaptiveJitter} onChange={(v) => set('adaptiveJitter', v)} />
      </Field>
      <Field title="Adaptive ceiling" description="Maximum buffering Adaptive Engine may add">
        <Slider label="Adaptive ceiling" value={s.jitterBufferCeilingMs} min={0} max={200} step={5} format={(v) => `${v} ms`} onChange={(v) => set('jitterBufferCeilingMs', Math.round(v))} />
      </Field>
      <Field title="Presentation" description="Direct has the lowest latency; Enhanced runs GPU upscaling and sharpening">
        <Segmented label="Presentation" value={s.renderMode} options={[{ value: 'direct', label: 'Direct' }, { value: 'enhanced', label: 'Enhanced' }]} onChange={(v) => set('renderMode', v)} />
      </Field>
      <Field title="Conservative adaptation" description="Higher thresholds and longer cooldowns for long-distance links">
        <Switch label="Conservative adaptation" checked={s.conservativeAdaptation} onChange={(v) => set('conservativeAdaptation', v)} />
      </Field>
      <Field title="Automatic keyframe recovery" description="Request a fresh frame from the console after freezes">
        <Switch label="Automatic keyframe recovery" checked={s.autoKeyframeRecovery} onChange={(v) => set('autoKeyframeRecovery', v)} />
      </Field>
    </fieldset>
  )
}

function StreamingSection() {
  const { settings, saveSettings, profile, toast } = useStore()
  const [editing, setEditing] = useState<string>(profile.id)
  const [rename, setRename] = useState<StreamProfile | null>(null)
  const [newName, setNewName] = useState('')
  const profiles = allProfiles(settings.customProfiles)
  const sel = profiles.find((p) => p.id === editing) ?? profile

  const duplicate = (p: StreamProfile) => {
    const name = `${p.name} copy`
    let id = `custom-${slug(name)}`
    let n = 2
    while (profiles.some((x) => x.id === id)) id = `custom-${slug(name)}-${n++}`
    void saveSettings((x) => ({ ...x, customProfiles: [...x.customProfiles, { id, name, description: `Based on ${p.name}.`, builtIn: false, settings: { ...p.settings } }] }))
    setEditing(id)
  }
  const remove = (p: StreamProfile) => {
    void saveSettings((x) => ({ ...x, customProfiles: x.customProfiles.filter((c) => c.id !== p.id), activeProfileId: x.activeProfileId === p.id ? 'balanced' : x.activeProfileId }))
    setEditing('balanced')
  }
  const doImport = async () => {
    const r = await nx().app.importFile()
    if (!r.ok) return toast({ title: 'Import failed', body: r.error.message, tone: 'danger' })
    if (!r.value) return
    try {
      const p = parseProfileImport(r.value, profiles.map((x) => x.id))
      await saveSettings((x) => ({ ...x, customProfiles: [...x.customProfiles, p] }))
      setEditing(p.id)
      toast({ title: `Imported “${p.name}”`, tone: 'ok' })
    } catch (e) {
      toast({ title: 'Import failed', body: (e as Error).message, tone: 'danger' })
    }
  }
  const doExport = async (p: StreamProfile) => {
    const r = await nx().app.exportFile(`${slug(p.name)}.nexus-profile.json`, serializeProfile(p))
    if (r.ok && r.value) toast({ title: 'Profile exported', body: r.value, tone: 'ok' })
  }

  return (
    <>
      <Card title="Streaming profiles" icon="bolt" actions={<button className="btn sm" onClick={() => void doImport()}><Icon name="upload" size={14} /> Import</button>}>
        <div className="grid cols-2" style={{ gap: 'var(--s2)' }}>
          {profiles.map((p) => (
            <button
              key={p.id}
              className="card"
              onClick={() => setEditing(p.id)}
              style={{ textAlign: 'left', cursor: 'pointer', padding: 'var(--s4)', borderColor: editing === p.id ? 'var(--accent-line)' : undefined, background: editing === p.id ? 'var(--surface-2)' : undefined, color: 'inherit' }}
            >
              <div className="row between">
                <strong>{p.name}</strong>
                <span className="row" style={{ gap: 'var(--s1)' }}>
                  {settings.activeProfileId === p.id && <span className="badge ok">Active</span>}
                  {p.builtIn && <span className="badge">Built-in</span>}
                </span>
              </div>
              <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>{p.description}</span>
            </button>
          ))}
        </div>
      </Card>
      <Card
        title={sel.name}
        icon="sliders"
        actions={
          <>
            {settings.activeProfileId !== sel.id && (
              <button className="btn sm primary" onClick={() => void saveSettings((x) => ({ ...x, activeProfileId: sel.id }))}>
                Use this profile
              </button>
            )}
            <button className="btn sm" onClick={() => duplicate(sel)}>
              <Icon name="copy" size={14} /> Duplicate
            </button>
            <button className="btn sm" onClick={() => void doExport(sel)}>
              <Icon name="download" size={14} /> Export
            </button>
            {!sel.builtIn && (
              <>
                <button className="btn sm" onClick={() => (setRename(sel), setNewName(sel.name))}>
                  Rename
                </button>
                <button className="btn sm danger" onClick={() => remove(sel)}>
                  <Icon name="trash" size={14} />
                </button>
              </>
            )}
          </>
        }
      >
        {sel.builtIn && <Callout tone="neutral">Built-in profiles are read-only. Duplicate one to customise every setting.</Callout>}
        <ProfileEditor p={sel} save={saveSettings} />
      </Card>
      {rename && (
        <Modal
          title="Rename profile"
          onClose={() => setRename(null)}
          actions={
            <>
              <button className="btn ghost" onClick={() => setRename(null)}>
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={!newName.trim()}
                onClick={() => {
                  void saveSettings((x) => ({ ...x, customProfiles: x.customProfiles.map((c) => (c.id === rename.id ? { ...c, name: newName.trim().slice(0, 48) } : c)) }))
                  setRename(null)
                }}
              >
                Save
              </button>
            </>
          }
        >
          <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="Profile name" maxLength={48} autoFocus />
        </Modal>
      )}
    </>
  )
}

function GraphicsSection() {
  const { settings, saveSettings, hardware } = useStore()
  const [decode, setDecode] = useState<{ h264: boolean | null; hevc: boolean | null }>({ h264: null, hevc: null })
  const [dirty, setDirty] = useState(false)
  useEffect(() => {
    const check = async (contentType: string) => {
      try {
        const r = await navigator.mediaCapabilities.decodingInfo({ type: 'webrtc', video: { contentType, width: 1920, height: 1080, bitrate: 20e6, framerate: 60 } })
        return r.supported ? r.powerEfficient : false
      } catch {
        return null
      }
    }
    void Promise.all([check('video/H264'), check('video/H265')]).then(([h264, hevc]) => setDecode({ h264, hevc }))
  }, [])
  const yesNo = (v: boolean | null) => (v === null ? 'Unknown' : v ? 'Hardware' : 'Software only')
  return (
    <Card title="Graphics" icon="monitor">
      <Field title="GPU preference" description="On hybrid laptops, choose which GPU decodes and renders. Applies after restart.">
        <Select
          label="GPU preference"
          value={settings.gpuPreference}
          options={[
            { value: 'high-performance', label: 'High performance (dedicated GPU)' },
            { value: 'low-power', label: 'Power saving (integrated GPU)' },
            { value: 'system', label: 'Let Windows decide' }
          ]}
          onChange={(v) => {
            setDirty(true)
            void saveSettings((x) => ({ ...x, gpuPreference: v }))
          }}
        />
        {(dirty || hardware?.gpuRestartNeeded) && (
          <button className="btn sm primary" onClick={() => void nx().app.relaunch()}>
            Restart
          </button>
        )}
      </Field>
      {hardware?.gpuRestartNeeded && !dirty && (
        <Callout tone="warn">Windows has been told to run Arnav Xbox Streaming on the GPU you chose. Restart the app for it to take effect.</Callout>
      )}
      <Callout tone="info">
        The dedicated GPU decodes 1080p60 with headroom and runs FSR in well under a millisecond. On battery, the integrated GPU uses less power, and with NVIDIA Advanced Optimus in dGPU mode the stream avoids a cross-adapter copy. Use Direct presentation if you choose power saving.
      </Callout>
      {hardware && (
        <div style={{ marginTop: 'var(--s3)' }}>
          {hardware.gpus.map((g) => (
            <Field key={g.device} title={g.device} description={`${g.vendor}${g.driver ? ` · driver ${g.driver}` : ''}`}>
              {g.active ? <span className="badge ok">In use by Arnav Xbox Streaming</span> : <span className="badge">Available</span>}
            </Field>
          ))}
          <Field title="H.264 decoding (1080p60, WebRTC)" description="As reported by the browser engine's media capabilities">
            <span className={`badge ${decode.h264 ? 'ok' : 'warn'}`}>{yesNo(decode.h264)}</span>
          </Field>
          <Field title="HEVC decoding (1080p60, WebRTC)">
            <span className={`badge ${decode.hevc ? 'ok' : ''}`}>{yesNo(decode.hevc)}</span>
          </Field>
          {hardware.displays.map((d, i) => (
            <Field key={i} title={`Display ${i + 1}${d.primary ? ' (primary)' : ''}`} description={`${d.width}×${d.height} at ${d.refreshHz} Hz · scale ${Math.round(d.scaleFactor * 100)}%`}>
              <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>Stream frame rate is independent of refresh rate</span>
            </Field>
          ))}
        </div>
      )}
    </Card>
  )
}

function NetworkSection() {
  const { settings, saveSettings } = useStore()
  const n = settings.network
  const [url, setUrl] = useState('')
  const [user, setUser] = useState('')
  const [cred, setCred] = useState('')
  return (
    <Card title="Network" icon="globe">
      <Field title="Prefer IPv6" description="Try IPv6 paths to the console first when both are available">
        <Switch label="Prefer IPv6" checked={n.preferIPv6} onChange={(v) => void saveSettings((x) => ({ ...x, network: { ...x.network, preferIPv6: v } }))} />
      </Field>
      <Field title="Expose local address for LAN play" description="Lets a console on the same network connect directly. Applies after restart.">
        <Switch label="Expose local address" checked={n.disableMdnsHostObfuscation} onChange={(v) => void saveSettings((x) => ({ ...x, network: { ...x.network, disableMdnsHostObfuscation: v } }))} />
      </Field>
      <Field title="Custom relay (TURN/STUN)" description="Optional. Only servers you control. Compare results in Network Lab.">
        <InfoTip text="Arnav Xbox Streaming never uses a relay by default. A TURN server close to the console or on a well-peered route can sometimes improve international paths; it can also add latency. Measure before keeping it." />
      </Field>
      {n.iceServers.map((s) => (
        <div key={s.urls} className="row between" style={{ padding: 'var(--s2) 0' }}>
          <span className="mono">{s.urls}</span>
          <button className="btn sm danger" onClick={() => void saveSettings((x) => ({ ...x, network: { ...x.network, iceServers: x.network.iceServers.filter((y) => y.urls !== s.urls) } }))}>
            Remove
          </button>
        </div>
      ))}
      <div className="row wrap" style={{ padding: 'var(--s2) 0' }}>
        <input className="input" placeholder="turn:relay.example.com:3478" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Relay URL" style={{ flex: 2 }} />
        <input className="input" placeholder="Username" value={user} onChange={(e) => setUser(e.target.value)} aria-label="Relay username" style={{ flex: 1, minWidth: 120 }} />
        <input className="input" placeholder="Credential" type="password" value={cred} onChange={(e) => setCred(e.target.value)} aria-label="Relay credential" style={{ flex: 1, minWidth: 120 }} />
        <button
          className="btn"
          disabled={!/^(stun|turns?):/i.test(url)}
          onClick={() => {
            void saveSettings((x) => ({ ...x, network: { ...x.network, iceServers: [...x.network.iceServers, { urls: url.trim(), ...(user ? { username: user } : {}), ...(cred ? { credential: cred } : {}) }] } }))
            setUrl('')
            setUser('')
            setCred('')
          }}
        >
          Add
        </button>
      </div>
      <Field title="Always use the relay" description="Forces all traffic through your TURN server (for A/B testing)">
        <Switch label="Always use the relay" checked={n.forceRelay} disabled={!n.iceServers.some((s) => /^turns?:/i.test(s.urls))} onChange={(v) => void saveSettings((x) => ({ ...x, network: { ...x.network, forceRelay: v } }))} />
      </Field>
      <Callout tone="neutral">Relay credentials are stored in Arnav Xbox Streaming settings on this PC and are removed from diagnostic reports.</Callout>
    </Card>
  )
}

export function InputTester() {
  const { settings } = useStore()
  const [state, setState] = useState<GamepadState | null>(null)
  const [pads, setPads] = useState<ConnectedPad[]>([])
  const [poll, setPoll] = useState({ hz: 0, jitterMs: 0 })
  const mgr = useRef<InputManager | null>(null)
  const testArea = useRef<HTMLDivElement>(null)
  const [kbm, setKbm] = useState({ active: false, captured: false })
  useEffect(() => {
    const m = new InputManager(settings.controller, { onStates: (s) => s[0] && setState(s.find((x) => x.index === 0) ?? s[0]), onPadsChanged: setPads })
    m.onKbmChange = setKbm
    m.start()
    if (testArea.current) m.attachKeyboardMouse(testArea.current)
    mgr.current = m
    const t = setInterval(() => setPoll(m.pollStats()), 1000)
    return () => {
      clearInterval(t)
      m.stop()
    }
  }, [settings.controller])
  const on = (b: keyof typeof ButtonBit) => !!state && (state.buttons & ButtonBit[b]) !== 0
  return (
    <div className="col">
      <div className="row between">
        <span className="muted" style={{ fontSize: 'var(--fs-13)' }}>{pads.length ? pads.map((p) => `P${p.slot + 1}: ${p.name}`).join(' · ') : 'Press a button on your controller to begin.'}</span>
        <span className="faint num" style={{ fontSize: 'var(--fs-12)' }}>
          {poll.hz > 0 ? `Polling ${poll.hz.toFixed(0)} Hz · σ ${poll.jitterMs.toFixed(2)} ms` : 'Measuring polling rate…'}
        </span>
      </div>
      <div className="row" style={{ gap: 'var(--s8)', alignItems: 'center' }}>
        <ControllerDiagram state={state} width={420} />
        <div className="col" style={{ gap: 'var(--s2)', flex: 1, minWidth: 220, fontSize: 'var(--fs-13)' }}>
          <div className="kv">
            <span>Left stick</span>
            <strong className="num">{(state?.lx ?? 0).toFixed(2)}, {(state?.ly ?? 0).toFixed(2)}</strong>
          </div>
          <div className="kv">
            <span>Right stick</span>
            <strong className="num">{(state?.rx ?? 0).toFixed(2)}, {(state?.ry ?? 0).toFixed(2)}</strong>
          </div>
          <div className="kv">
            <span>Triggers</span>
            <strong className="num">{Math.round((state?.lt ?? 0) * 100)}% / {Math.round((state?.rt ?? 0) * 100)}%</strong>
          </div>
          <div className="kv">
            <span>Buttons held</span>
            <strong>{state ? (Object.keys(ButtonBit) as (keyof typeof ButtonBit)[]).filter((b) => on(b)).join(', ') || 'none' : '—'}</strong>
          </div>
          <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>Values shown after your deadzones and remapping, exactly as sent to the console.</span>
        </div>
      </div>
      <div
        ref={testArea}
        className="mouse-test"
        data-captured={kbm.captured}
        role="button"
        tabIndex={0}
      >
        {settings.controller.kbmMode === 'off' ? (
          <span>Keyboard & mouse is off. Turn it on below to test it here.</span>
        ) : !kbm.active ? (
          <span>A controller is connected, so Auto mode has paused keyboard & mouse. Choose "Always on" below to use both.</span>
        ) : kbm.captured ? (
          <span>
            <strong style={{ color: 'var(--text-1)' }}>Mouse captured.</strong> Move the mouse, click and press keys; the diagram shows what the console receives. Press Esc to release.
          </span>
        ) : (
          <span>
            <strong style={{ color: 'var(--text-1)' }}>Click here to test mouse & keyboard</strong>
            <br />
            The first click captures the mouse; Esc releases it.
          </span>
        )}
      </div>
      {pads.some((p) => p.vibration) && (
        <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => mgr.current?.testRumble(0)}>
          Test vibration
        </button>
      )}
    </div>
  )
}

function useCapture(kind: 'button' | 'key', onCapture: (v: string | number) => void) {
  const [active, setActive] = useState<string | null>(null)
  useEffect(() => {
    if (!active) return
    if (kind === 'key') {
      const h = (e: KeyboardEvent) => {
        e.preventDefault()
        if (e.code !== 'Escape') onCapture(e.code)
        setActive(null)
      }
      window.addEventListener('keydown', h, { once: true, capture: true })
      return () => window.removeEventListener('keydown', h, { capture: true })
    }
    const start = performance.now()
    const t = setInterval(() => {
      if (performance.now() - start > 8000) return setActive(null)
      for (const gp of navigator.getGamepads()) {
        const i = gp?.buttons.findIndex((b) => b.pressed) ?? -1
        if (i >= 0) {
          onCapture(i)
          setActive(null)
          return
        }
      }
    }, 20)
    return () => clearInterval(t)
  }, [active, kind, onCapture])
  return [active, setActive] as const
}

function ControllerSection() {
  const { settings, saveSettings } = useStore()
  const c = settings.controller
  const setC = (patch: Partial<typeof c>) => void saveSettings((x) => ({ ...x, controller: { ...x.controller, ...patch } }))
  const [target, setTarget] = useState<string | null>(null)
  const [cap, setCap] = useCapture('button', (v) => target && setC({ buttonMap: { ...c.buttonMap, [target]: v as number } }))
  const [keyTarget, setKeyTarget] = useState<string | null>(null)
  const [kcap, setKcap] = useCapture('key', (code) => {
    if (!keyTarget) return
    const km = Object.fromEntries(Object.entries(c.keyMap).filter(([, t]) => t !== keyTarget))
    km[code as string] = keyTarget
    setC({ keyMap: km })
  })
  const keysFor = (t: string) => Object.entries(c.keyMap).filter(([, v]) => v === t).map(([k]) => k)
  const setMouse = (patch: Partial<typeof c.mouse>) => setC({ mouse: { ...c.mouse, ...patch } })
  return (
    <>
      <Card title="Input tester" icon="gamepad">
        <InputTester />
      </Card>
      <Card title="Controller" icon="gamepad">
        <Field title="Left stick deadzone">
          <Slider label="Left stick deadzone" value={c.leftStickDeadzone} min={0} max={0.5} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setC({ leftStickDeadzone: v })} />
        </Field>
        <Field title="Right stick deadzone">
          <Slider label="Right stick deadzone" value={c.rightStickDeadzone} min={0} max={0.5} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setC({ rightStickDeadzone: v })} />
        </Field>
        <Field title="Left trigger deadzone">
          <Slider label="Left trigger deadzone" value={c.leftTriggerDeadzone} min={0} max={0.5} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setC({ leftTriggerDeadzone: v })} />
        </Field>
        <Field title="Right trigger deadzone">
          <Slider label="Right trigger deadzone" value={c.rightTriggerDeadzone} min={0} max={0.5} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setC({ rightTriggerDeadzone: v })} />
        </Field>
        <Field title="Vibration" description="Forward rumble from the game to your controller">
          <Switch label="Vibration" checked={c.vibration} onChange={(v) => setC({ vibration: v })} />
        </Field>
        <Field title="Vibration intensity">
          <Slider label="Vibration intensity" value={c.vibrationIntensity} min={0} max={1} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setC({ vibrationIntensity: v })} />
        </Field>
        <Field title="Impulse trigger rumble" description="Xbox Series/One controllers on Windows, where the driver supports it">
          <Switch label="Impulse trigger rumble" checked={c.triggerRumble} onChange={(v) => setC({ triggerRumble: v })} />
        </Field>
        <Field title="Xbox button shortcut" description="Windows hides the Xbox button from apps; hold View + Menu instead">
          <Slider label="Xbox button hold time" value={c.guideChordMs} min={0} max={2000} step={100} format={(v) => (v === 0 ? 'Off' : `${(v / 1000).toFixed(1)} s`)} onChange={(v) => setC({ guideChordMs: v })} />
        </Field>
      </Card>
      <Card title="Button mapping" icon="sliders" actions={<button className="btn sm ghost" onClick={() => setC({ buttonMap: { ...DEFAULT_BUTTON_MAP } })}>Reset</button>}>
        <div className="grid cols-2" style={{ columnGap: 'var(--s8)' }}>
          {XBOX_BUTTONS.map((b) => (
            <Field key={b} title={b}>
              <span className="kbd">#{c.buttonMap[b]}</span>
              <button className="btn sm" onClick={() => (setTarget(b), setCap(b))}>
                {cap === b ? 'Press a button…' : 'Remap'}
              </button>
            </Field>
          ))}
        </div>
      </Card>
      <Card
        title="Keyboard & mouse"
        icon="keyboard"
        actions={
          <button className="btn sm ghost" onClick={() => setC({ keyMap: { ...DEFAULT_KEY_MAP }, mouseMap: { ...DEFAULT_MOUSE_MAP }, mouse: { ...DEFAULT_CONTROLLER.mouse } })}>
            Reset all
          </button>
        }
      >
        <Callout tone="neutral">
          Keyboard and mouse drive a virtual Xbox controller, so every game works without changes. The mouse moves the right stick (camera/aim), WASD the left stick. In a stream, click to capture the mouse, press Esc to release it and F1 to see the keys.
        </Callout>
        <Field title="Mode" description="Auto turns keyboard & mouse on whenever no controller is connected">
          <Segmented
            label="Keyboard and mouse mode"
            value={c.kbmMode}
            options={[
              { value: 'off', label: 'Off' },
              { value: 'auto', label: 'Auto' },
              { value: 'on', label: 'Always on' }
            ]}
            onChange={(v) => setC({ kbmMode: v })}
          />
        </Field>
        <h3 style={{ marginTop: 'var(--s5)' }}>Mouse look</h3>
        <Field title="Sensitivity" description="How far the camera turns for a given mouse movement">
          <Slider label="Mouse sensitivity" value={c.mouse.sensitivity} min={0.1} max={5} format={(v) => `${v.toFixed(2)}×`} onChange={(v) => setMouse({ sensitivity: v })} />
        </Field>
        <Field title="Vertical sensitivity" description="Up/down speed relative to left/right">
          <Slider label="Vertical sensitivity" value={c.mouse.yRatio} min={0.3} max={2} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setMouse({ yRatio: v })} />
        </Field>
        <Field title="Invert vertical look">
          <Switch label="Invert vertical look" checked={c.mouse.invertY} onChange={(v) => setMouse({ invertY: v })} />
        </Field>
        <Field title="Anti-deadzone" description="Games ignore small stick movements; raise this if slow mouse movements do nothing">
          <Slider label="Anti-deadzone" value={c.mouse.antiDeadzone} min={0} max={0.5} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setMouse({ antiDeadzone: v })} />
        </Field>
        <Field title="Response curve" description="Below 1 boosts small movements; above 1 adds precision for fine aiming">
          <Slider label="Response curve" value={c.mouse.curve} min={0.4} max={2} format={(v) => v.toFixed(2)} onChange={(v) => setMouse({ curve: v })} />
        </Field>
        <Field title="Smoothing" description="Lower feels more direct; higher hides uneven mouse reports">
          <Slider label="Mouse smoothing" value={c.mouse.smoothingMs} min={2} max={40} step={1} format={(v) => `${Math.round(v)} ms`} onChange={(v) => setMouse({ smoothingMs: Math.round(v) })} />
        </Field>
        <h3 style={{ marginTop: 'var(--s5)' }}>Mouse buttons</h3>
        <div className="grid cols-2" style={{ columnGap: 'var(--s8)' }}>
          {MOUSE_INPUTS.map((mi) => (
            <Field key={mi} title={MOUSE_LABEL[mi]}>
              <Select label={MOUSE_LABEL[mi]} value={c.mouseMap[mi]} options={MOUSE_TARGETS.map((t) => ({ value: t, label: TARGET_LABEL[t] ?? t }))} onChange={(v) => setC({ mouseMap: { ...c.mouseMap, [mi]: v } })} />
            </Field>
          ))}
        </div>
        <h3 style={{ marginTop: 'var(--s5)' }}>Keys</h3>
        <div className="grid cols-2" style={{ columnGap: 'var(--s8)' }}>
          {KEY_TARGETS.map((t) => (
            <Field key={t} title={TARGET_LABEL[t] ?? t}>
              <span className="row" style={{ gap: 4 }}>
                {keysFor(t).length ? keysFor(t).map((k) => <span key={k} className="kbd">{keyLabel(k)}</span>) : <span className="kbd">—</span>}
              </span>
              <button className="btn sm" onClick={() => (setKeyTarget(t), setKcap(t))}>
                {kcap === t ? 'Press a key…' : 'Change'}
              </button>
            </Field>
          ))}
        </div>
        <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>
          Changing a control replaces all keys bound to it with the one you press. Esc and F-keys are reserved for Arnav Xbox Streaming. Tip: turn off the Windows Sticky Keys shortcut (Settings › Accessibility › Keyboard) so pressing Shift repeatedly doesn't open a prompt mid-game.
        </span>
      </Card>
    </>
  )
}

function AudioSection() {
  const { settings, saveSettings } = useStore()
  const [dev, setDev] = useState<{ outputs: MediaDeviceInfo[]; inputs: MediaDeviceInfo[] }>({ outputs: [], inputs: [] })
  useEffect(() => {
    void listAudioDevices().then(setDev)
  }, [])
  const a = settings.audio
  const setA = (patch: Partial<typeof a>) => void saveSettings((x) => ({ ...x, audio: { ...x.audio, ...patch } }))
  return (
    <Card title="Audio" icon="volume">
      <Field title="Output device" description="Wired, USB and Bluetooth devices. Switches back to default if a device disappears.">
        <Select label="Output device" value={a.outputDeviceId} options={[{ value: '', label: 'System default' }, ...dev.outputs.filter((d) => d.deviceId !== 'default').map((d) => ({ value: d.deviceId, label: d.label || 'Audio device' }))]} onChange={(v) => setA({ outputDeviceId: v })} />
      </Field>
      <Field title="Volume">
        <Slider label="Volume" value={a.volume} min={0} max={1} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setA({ volume: v })} />
      </Field>
      <Field title="Mute">
        <Switch label="Mute" checked={a.muted} onChange={(v) => setA({ muted: v })} />
      </Field>
      <Field title="Night mode" description="Evens out loud and quiet sounds: quieter explosions, clearer dialogue. Good for late nights or laptop speakers.">
        <Switch label="Night mode" checked={a.nightMode} onChange={(v) => setA({ nightMode: v })} />
      </Field>
      <Field title="Microphone (experimental)" description="Sends voice chat on the session's audio channel. Not yet verified on all consoles.">
        <Switch label="Microphone" checked={settings.experimental.microphone} onChange={(v) => void saveSettings((x) => ({ ...x, experimental: { ...x.experimental, microphone: v } }))} />
      </Field>
      {settings.experimental.microphone && (
        <Field title="Microphone device">
          <Select label="Microphone device" value={a.inputDeviceId} options={[{ value: '', label: 'System default' }, ...dev.inputs.filter((d) => d.deviceId !== 'default').map((d) => ({ value: d.deviceId, label: d.label || 'Microphone' }))]} onChange={(v) => setA({ inputDeviceId: v })} />
        </Field>
      )}
    </Card>
  )
}

/** Xbox green or the player's own Xbox profile colour, each shown as a swatch. */
function AccentField({ value, onChange }: { value: 'xbox' | 'profile'; onChange: (v: 'xbox' | 'profile') => void }) {
  const { account } = useStore()
  const color = useProfile(account.signedIn).data?.color
  const mine = color ? accentPalette(color) : null
  // A plain function (not a component defined here), so buttons keep focus across renders.
  const option = (v: 'xbox' | 'profile', label: string, swatch: string) => (
    <button key={v} className={`accent-option ${value === v ? 'on' : ''}`} aria-pressed={value === v} onClick={() => onChange(v)} disabled={v === 'profile' && !mine}>
      <i style={{ background: swatch }} />
      {label}
    </button>
  )
  return (
    <Field title="Accent colour" description={mine ? 'Buttons, highlights and progress take this colour. Your profile colour is adjusted where needed so text stays easy to read.' : 'Sign in to use the colour from your Xbox profile.'}>
      <div className="row" style={{ gap: 8 }} role="group" aria-label="Accent colour">
        {option('xbox', 'Xbox green', '#13873b')}
        {option('profile', 'My Xbox colour', mine?.accent ?? '#3a3a3a')}
      </div>
    </Field>
  )
}

function DisplaySection() {
  const { settings, saveSettings } = useStore()
  const d = settings.display
  const setD = (patch: Partial<typeof d>) => void saveSettings((x) => ({ ...x, display: { ...x.display, ...patch } }))
  return (
    <Card title="Display" icon="layers">
      <Field title="Start streams in fullscreen">
        <Switch label="Start in fullscreen" checked={d.startFullscreen} onChange={(v) => setD({ startFullscreen: v })} />
      </Field>
      <Field title="Theme from your game" description="Home takes its background and accent colour from the game you last played">
        <Switch label="Theme from your game" checked={d.gameTheme} onChange={(v) => setD({ gameTheme: v })} />
      </Field>
      <AccentField value={d.accent} onChange={(v) => setD({ accent: v })} />
      <Field title="Open the app in full screen" description="For a TV or couch setup. F11 leaves full screen.">
        <Switch label="Open the app in full screen" checked={d.launchFullscreen} onChange={(v) => setD({ launchFullscreen: v })} />
      </Field>
      <Field title="Performance overlay" description="F2 cycles levels while streaming">
        <Segmented label="Overlay level" value={d.overlayLevel} options={[{ value: 'off', label: 'Off' }, { value: 'minimal', label: 'Minimal' }, { value: 'detailed', label: 'Detailed' }, { value: 'engineering', label: 'Engineering' }]} onChange={(v) => setD({ overlayLevel: v })} />
      </Field>
      <Field title="Overlay size">
        <Slider label="Overlay size" value={d.overlayScale} min={0.6} max={2} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setD({ overlayScale: v })} />
      </Field>
      <Field title="Overlay background opacity">
        <Slider label="Overlay opacity" value={d.overlayOpacity} min={0.2} max={1} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setD({ overlayOpacity: v })} />
      </Field>
      <Field title="Reset overlay position">
        <button className="btn sm" onClick={() => setD({ overlayPosition: { x: 16, y: 16 } })}>
          Reset
        </button>
      </Field>
      <Field title="Custom console and brand images" description="Images you are licensed to use. Put them in this folder with the names from docs/BRAND_ASSETS.md; they survive updates. Restart Arnav Xbox Streaming after changing them.">
        <button className="btn sm" onClick={() => void nx().app.openBrandFolder()}>
          Open folder
        </button>
      </Field>
      <Field title="Hide stream controls after">
        <Slider label="Hide controls after" value={d.hideToolbarAfterMs} min={800} max={10000} step={100} format={(v) => `${(v / 1000).toFixed(1)} s`} onChange={(v) => setD({ hideToolbarAfterMs: v })} />
      </Field>
    </Card>
  )
}

function AccessibilitySection() {
  const { settings, saveSettings } = useStore()
  return (
    <Card title="Accessibility" icon="eye">
      <Field title="Reduce motion" description="Turns off interface animations">
        <Segmented label="Reduce motion" value={settings.reducedMotion} options={[{ value: 'system', label: 'System' }, { value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} onChange={(v) => void saveSettings((x) => ({ ...x, reducedMotion: v }))} />
      </Field>
      <Field title="Text and interface size" description="Ctrl + plus / minus anywhere, Ctrl + 0 resets. Streams always play at 100%.">
        <Segmented
          label="Interface size"
          value={String(settings.uiScale)}
          options={[...new Set(['0.9', '1', '1.1', '1.25', '1.4', String(settings.uiScale)])].sort((a, b) => +a - +b).map((v) => ({ value: v, label: `${Math.round(+v * 100)}%` }))}
          onChange={(v) => void saveSettings((x) => ({ ...x, uiScale: Number(v) }))}
        />
      </Field>
      <Field title="Controller navigation" description="D-pad or left stick moves, A selects, B goes back, Y searches, LB/RB switch tabs, right stick scrolls">
        <span className="badge ok">Always on</span>
      </Field>
      <Field title="Navigation sounds" description="Soft clicks when you move around with a controller. Never plays during a stream.">
        <Switch label="Navigation sounds" checked={settings.uiSounds} onChange={(v) => void saveSettings((x) => ({ ...x, uiSounds: v }))} />
      </Field>
      <Field title="Keyboard navigation" description="Tab and Shift+Tab move through every control; focus is always visible">
        <span className="badge ok">Always on</span>
      </Field>
    </Card>
  )
}

/** Export everything to a file and import it on another PC (sign-in is never included). */
function TransferSection() {
  const { toast, refreshHistory } = useStore()
  const [opts, setOpts] = useState({ images: true, history: true })
  const [pending, setPending] = useState<BackupSummary | null>(null)
  const [busy, setBusy] = useState(false)
  const exportNow = async () => {
    setBusy(true)
    const r = await nx().backup.export(opts)
    setBusy(false)
    if (!r.ok) return toast({ title: 'Export failed', body: r.error.message, tone: 'danger' })
    if (r.value) toast({ title: 'Setup exported', body: 'Copy the file to your other PC and import it there.', tone: 'ok' })
  }
  const pick = async () => {
    const r = await nx().backup.inspect()
    if (!r.ok) return toast({ title: 'Could not read that file', body: r.error.message, tone: 'danger' })
    if (r.value) setPending(r.value)
  }
  const apply = async () => {
    setBusy(true)
    const r = await nx().backup.apply(opts)
    setBusy(false)
    setPending(null)
    if (!r.ok) return toast({ title: 'Import failed', body: r.error.message, tone: 'danger' })
    void refreshHistory()
    toast({ title: 'Setup imported', body: r.value.images ? 'Restart the app to see the imported console pictures.' : 'Your settings, profiles and keys are in place.', tone: 'ok' })
  }
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
  return (
    <Card title="Move to another PC" icon="upload">
      <p className="muted" style={{ margin: '0 0 8px' }}>
        Take your whole setup to another PC: settings, streaming profiles, keyboard & mouse keys, per-game and per-network setups. Sign in there with your Microsoft account as usual; sign-in is never put in the file. Graphics card, audio devices and overlay position stay as they are on each PC.
      </p>
      <Field title="Include console pictures" description="The Xbox photos you added (a few megabytes)">
        <Switch label="Include console pictures" checked={opts.images} onChange={(v) => setOpts((o) => ({ ...o, images: v }))} />
      </Field>
      <Field title="Include play history" description="Your last 100 sessions, for stats and the connection advisor">
        <Switch label="Include play history" checked={opts.history} onChange={(v) => setOpts((o) => ({ ...o, history: v }))} />
      </Field>
      <Field title="Export this PC's setup" description="Saves an .axsetup file you can copy to a USB stick, OneDrive or anywhere">
        <button className="btn primary" disabled={busy} onClick={() => void exportNow()}>
          <Icon name="download" size={15} /> Export
        </button>
      </Field>
      <Field title="Import a setup" description="From a file exported on another PC">
        <button className="btn secondary" disabled={busy} onClick={() => void pick()}>
          <Icon name="upload" size={15} /> Choose file
        </button>
      </Field>
      {pending && (
        <Modal
          title="Import this setup?"
          onClose={() => setPending(null)}
          actions={
            <>
              <button className="btn ghost" onClick={() => setPending(null)}>
                Cancel
              </button>
              <button className="btn primary" disabled={busy} onClick={() => void apply()}>
                Import
              </button>
            </>
          }
        >
          <p>
            Exported from version {pending.appVersion}
            {pending.exportedAt ? ` on ${new Date(pending.exportedAt).toLocaleString()}` : ''}. It contains:
          </p>
          <ul className="muted" style={{ margin: '4px 0 8px', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <li>All settings and keyboard & mouse keys</li>
            <li>{plural(pending.profiles, 'custom profile')}</li>
            <li>{plural(pending.games, 'game setup')}</li>
            <li>{plural(pending.networks, 'network profile')}</li>
            {pending.images > 0 && <li>{plural(pending.images, 'console picture')}{opts.images ? '' : ' (skipped: turned off above)'}</li>}
            {pending.sessions > 0 && <li>{plural(pending.sessions, 'session')} of play history{opts.history ? ' (added to this PC’s)' : ' (skipped: turned off above)'}</li>}
          </ul>
          <p className="faint" style={{ fontSize: 13 }}>Your settings here are replaced, except this PC's graphics card, audio devices and overlay position. Custom profiles made on this PC are kept.</p>
        </Modal>
      )}
    </Card>
  )
}

function PrivacySection() {
  const { toast } = useStore()
  const [confirm, setConfirm] = useState(false)
  return (
    <Card title="Privacy" icon="shield">
      <Field title="Telemetry" description="Arnav Xbox Streaming sends no usage data or crash reports anywhere. Crash dumps stay on this PC.">
        <span className="badge ok">None collected</span>
      </Field>
      <Field title="Diagnostic report" description="Exports logs and measurements with tokens, e-mail addresses, gamertag and public IPs removed">
        <button className="btn" onClick={() => void nx().logs.exportReport({}).then((r) => r.ok && r.value && toast({ title: 'Report saved', body: r.value, tone: 'ok' }))}>
          Export
        </button>
      </Field>
      <Field title="Session history">
        <button className="btn" onClick={() => void nx().session.clearHistory().then(() => toast({ title: 'History cleared', tone: 'ok' }))}>
          Clear
        </button>
      </Field>
      <Field title="Delete all local data" description="Signs out and removes credentials, settings, profiles, history and logs from this PC">
        <button className="btn danger" onClick={() => setConfirm(true)}>
          Delete everything
        </button>
      </Field>
      {confirm && (
        <Modal
          title="Delete all Arnav Xbox Streaming data?"
          onClose={() => setConfirm(false)}
          actions={
            <>
              <button className="btn ghost" onClick={() => setConfirm(false)}>
                Cancel
              </button>
              <button className="btn primary" onClick={() => void nx().app.deleteAllData().then(() => nx().app.relaunch())}>
                Delete and restart
              </button>
            </>
          }
        >
          <p>This cannot be undone. Your consoles and Microsoft account are not affected.</p>
        </Modal>
      )}
    </Card>
  )
}

function AdvancedSection() {
  const { settings, saveSettings } = useStore()
  const [logs, setLogs] = useState<LogEntryForUi[]>([])
  useEffect(() => {
    void nx().logs.recent().then(setLogs)
  }, [])
  return (
    <>
      <Card title="Advanced" icon="cpu">
        <Field
          title="Advertise 1080p decoding (H.264 level 4.2)"
          description="Chromium tells the console it can only receive H.264 level 3.1, which caps a stream at 720p. Arnav Xbox Streaming declares level 4.2 instead. Falls back automatically if the console refuses. Turn off to compare."
        >
          <Switch label="Advertise H.264 level 4.2" checked={settings.experimental.h264Level42} onChange={(v) => void saveSettings((x) => ({ ...x, experimental: { ...x.experimental, h264Level42: v } }))} />
        </Field>
        <Field title="Reconnection attempts" description="Before a lost session is given up">
          <Slider label="Reconnection attempts" value={settings.maxReconnectAttempts} min={0} max={20} step={1} format={(v) => `${v}`} onChange={(v) => void saveSettings((x) => ({ ...x, maxReconnectAttempts: Math.round(v) }))} />
        </Field>
      </Card>
      <Card title="Recent log" icon="file" actions={<button className="btn sm ghost" onClick={() => void nx().logs.recent().then(setLogs)}>Refresh</button>}>
        <div className="mono" style={{ maxHeight: 320, overflow: 'auto', fontSize: 11, lineHeight: 1.6, userSelect: 'text' }}>
          {logs.slice(-200).map((l, i) => (
            <div key={i} style={{ color: l.level === 'error' ? 'var(--danger)' : l.level === 'warn' ? 'var(--warn)' : 'var(--text-2)' }}>
              {new Date(l.t).toLocaleTimeString()} [{l.scope}] {l.message}
            </div>
          ))}
        </div>
      </Card>
    </>
  )
}

function UpdatesSection() {
  const { update, settings, saveSettings } = useStore()
  const [version, setVersion] = useState('')
  useEffect(() => {
    void nx().app.info().then((i) => setVersion(i.version))
  }, [])
  const label: Record<string, string> = {
    idle: 'Not checked yet',
    checking: 'Checking…',
    available: `Version ${update.version} is available`,
    'not-available': 'Arnav Xbox Streaming is up to date',
    downloading: `Downloading… ${update.progress ?? 0}%`,
    downloaded: `Version ${update.version} is ready to install`,
    error: update.message ?? 'Update check failed',
    disabled: update.message ?? 'Updates disabled'
  }
  return (
    <Card title="Updates" icon="download">
      <Field title={`Arnav Xbox Streaming ${version}`} description={label[update.state]}>
        {update.state === 'available' && (
          <button className="btn primary" onClick={() => void nx().updates.download()}>
            Download
          </button>
        )}
        {update.state === 'downloaded' && (
          <button className="btn primary" onClick={() => void nx().updates.install()}>
            Restart and install
          </button>
        )}
        {['idle', 'not-available', 'error'].includes(update.state) && (
          <button className="btn" onClick={() => void nx().updates.check()}>
            Check now
          </button>
        )}
        {update.state === 'checking' && <span className="spinner" />}
      </Field>
      {update.state === 'downloading' && (
        <div className="progress" style={{ margin: 'var(--s2) 0' }}>
          <div style={{ width: `${update.progress ?? 0}%` }} />
        </div>
      )}
      {update.releaseNotes && <p className="muted" style={{ whiteSpace: 'pre-wrap', fontSize: 'var(--fs-13)' }}>{update.releaseNotes}</p>}
      <Field title="Check for updates automatically" description="Checks GitHub Releases at startup. Downloads only when you choose; never installs during a session.">
        <Switch label="Automatic update checks" checked={settings.autoCheckUpdates} onChange={(v) => void saveSettings((x) => ({ ...x, autoCheckUpdates: v }))} />
      </Field>
      <Callout tone="neutral">Updates are verified against the SHA-512 checksum published with each release before installing.</Callout>
    </Card>
  )
}

function AboutSection() {
  const [info, setInfo] = useState<{ version: string; electron: string; chrome: string; platform: string } | null>(null)
  useEffect(() => {
    void nx().app.info().then(setInfo)
  }, [])
  return (
    <Card title="About Arnav Xbox Streaming" icon="info">
      <Field title="Version" description={info ? `Electron ${info.electron} · Chromium ${info.chrome} · ${info.platform}` : ''}>
        <span className="mono">{info?.version}</span>
      </Field>
      <Field title="Report a problem" description="Describe what went wrong; a GitHub issue opens with the details filled in for you to check and post">
        <button className="btn" onClick={() => openReportProblem()}>
          Report a problem
        </button>
      </Field>
      <Field title="Source code and releases" description="Open source under the MIT license">
        <button className="btn" onClick={() => void nx().app.openExternal('https://github.com/Arnav-Dugad/nexus-remote-play')}>
          <Icon name="external" size={14} /> GitHub
        </button>
      </Field>
      <Field title="Third-party notices" description="Protocol knowledge from Greenlight, XStreaming and xal-node (MIT); FSR 1 and CAS algorithms by AMD (MIT)">
        <button className="btn" onClick={() => void nx().app.openExternal('https://github.com/Arnav-Dugad/nexus-remote-play/blob/main/THIRD_PARTY_NOTICES.md')}>
          View
        </button>
      </Field>
      <Callout tone="neutral">Arnav Xbox Streaming is an independent project. It is not affiliated with, endorsed by or sponsored by Microsoft, Xbox, NVIDIA or AMD. Xbox is a trademark of Microsoft Corporation.</Callout>
      <span className="faint" style={{ fontSize: 'var(--fs-12)', marginTop: 'var(--s3)', display: 'block' }}>
        Built-in profiles: {BUILT_IN_PROFILES.map((p) => p.name).join(', ')}.
      </span>
    </Card>
  )
}

import { useEffect, useState } from 'react'
import { DEFAULT_BUTTON_MAP, DEFAULT_CONTROLLER, DEFAULT_KEY_MAP, DEFAULT_MOUSE_MAP, KEY_TARGETS, MOUSE_INPUTS, MOUSE_TARGETS, XBOX_BUTTONS } from '../../../shared/settings'
import type { BackupSummary } from '../../../shared/types'
import { ConnectionCheck } from '../components/ConnectionCheck'
import { ControllerPreview } from '../components/ControllerPreview'
import { Icon, type IconName } from '../components/Icon'
import { keyLabel, MOUSE_LABEL, TARGET_LABEL } from '../components/KeyGuide'
import { PhoneCompanionField } from '../components/PhoneCompanion'
import { openReportProblem } from '../components/ReportProblem'
import { SignInPanel } from '../components/SignIn'
import { Callout, Card, Field, Modal, Segmented, Select, Slider, Switch } from '../components/ui'
import { nx } from '../lib/bridge'
import { useStore } from '../lib/store'
import { PadGlyph } from '../components/ButtonHints'

// Controller buttons drawn as Xbox does, next to their names when remapping.
const BUTTON_GLYPH: Record<string, Parameters<typeof PadGlyph>[0]['b'] | undefined> = { A: 'A', B: 'B', X: 'X', Y: 'Y', LeftShoulder: 'LB', RightShoulder: 'RB', LeftTrigger: 'LT', RightTrigger: 'RT', View: 'View', Menu: 'Menu' }

/**
 * Only what needs the player. Everything the app can decide (stream quality, network, GPU, audio
 * device, language, recording, reconnection, updates, overlay) is automatic and has no setting.
 */
const SECTIONS: { id: string; label: string; icon: IconName }[] = [
  { id: 'general', label: 'General', icon: 'settings' },
  { id: 'controls', label: 'Controls', icon: 'gamepad' },
  { id: 'account', label: 'Account', icon: 'user' },
  { id: 'help', label: 'Help', icon: 'route' },
  { id: 'about', label: 'About', icon: 'info' }
]

export function SettingsScreen() {
  const { settingsSection, navigate } = useStore()
  const active = SECTIONS.some((s) => s.id === settingsSection) ? settingsSection : 'general'
  return (
    <div className="page settings-page">
      <div className="page-header">
        <div>
          <h1>Settings</h1>
          <p>Everything else is automatic.</p>
        </div>
      </div>
      <div className="settings-layout">
        <nav className="col settings-nav" aria-label="Settings sections">
          {SECTIONS.map((s) => (
            <button key={s.id} className="nav-item" aria-current={active === s.id ? 'page' : undefined} onClick={() => navigate('settings', { section: s.id })}>
              <Icon name={s.icon} size={17} />
              {s.label}
            </button>
          ))}
        </nav>
        <div className="col settings-body" data-section={active}>
          {active === 'general' && <GeneralSection />}
          {active === 'controls' && <ControlsSection />}
          {active === 'account' && <AccountSection />}
          {active === 'help' && <HelpSection />}
          {active === 'about' && <AboutSection />}
        </div>
      </div>
    </div>
  )
}

function GeneralSection() {
  const { settings, saveSettings } = useStore()
  return (
    <Card title="General" icon="settings">
      <Field title="Friend notifications" description="When a friend comes online or starts a game. Never while you stream.">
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
      <Field title="Start with Windows" description="Opens quietly in the notification area, so friend notifications keep coming when the window is closed.">
        <Switch label="Start with Windows" checked={settings.startWithWindows} onChange={(v) => void saveSettings((x) => ({ ...x, startWithWindows: v, keepRunning: v }))} />
      </Field>
      <Field title="Night mode" description="Quieter explosions, clearer voices">
        <Switch label="Night mode" checked={settings.audio.nightMode} onChange={(v) => void saveSettings((x) => ({ ...x, audio: { ...x.audio, nightMode: v } }))} />
      </Field>
      <PhoneCompanionField />
    </Card>
  )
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

/** Controls: vibration and mouse feel up front; remapping folded away until wanted. */
function ControlsSection() {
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
      <Card title="Controller" icon="gamepad">
        <ControllerPreview />
        <Field title="Vibration" description="Rumble from the game on your controller">
          <Switch label="Vibration" checked={c.vibration} onChange={(v) => setC({ vibration: v })} />
        </Field>
        <details className="disclosure">
          <summary>Change button mapping</summary>
          <div className="grid cols-2" style={{ columnGap: 'var(--s8)' }}>
            {XBOX_BUTTONS.map((b) => (
              <Field key={b} title={TARGET_LABEL[b] ?? b} lead={BUTTON_GLYPH[b] && <PadGlyph b={BUTTON_GLYPH[b]!} size={20} />}>
                <span className="kbd">#{c.buttonMap[b]}</span>
                <button className="btn sm" onClick={() => (setTarget(b), setCap(b))}>
                  {cap === b ? 'Press a button…' : 'Remap'}
                </button>
              </Field>
            ))}
          </div>
          <button className="btn sm ghost" onClick={() => setC({ buttonMap: { ...DEFAULT_BUTTON_MAP } })}>
            Reset buttons
          </button>
        </details>
      </Card>
      <Card title="Keyboard & mouse" icon="keyboard">
        <p className="muted" style={{ margin: '0 0 8px', fontSize: 'var(--fs-13)' }}>
          Used automatically when no controller is connected. Click the game to start; Esc frees the mouse and F1 shows the keys.
        </p>
        <Field title="Mouse sensitivity" description="How far the camera turns when you move the mouse">
          <Slider label="Mouse sensitivity" value={c.mouse.sensitivity} min={0.1} max={5} format={(v) => `${v.toFixed(2)}×`} onChange={(v) => setMouse({ sensitivity: v })} />
        </Field>
        <Field title="Invert vertical look">
          <Switch label="Invert vertical look" checked={c.mouse.invertY} onChange={(v) => setMouse({ invertY: v })} />
        </Field>
        <details className="disclosure">
          <summary>Change keys and mouse buttons</summary>
          <h3>Mouse buttons</h3>
          <div className="grid cols-2" style={{ columnGap: 'var(--s8)' }}>
            {MOUSE_INPUTS.map((mi) => (
              <Field key={mi} title={MOUSE_LABEL[mi]}>
                <Select label={MOUSE_LABEL[mi]} value={c.mouseMap[mi]} options={MOUSE_TARGETS.map((t) => ({ value: t, label: TARGET_LABEL[t] ?? t }))} onChange={(v) => setC({ mouseMap: { ...c.mouseMap, [mi]: v } })} />
              </Field>
            ))}
          </div>
          <h3>Keys</h3>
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
          <button className="btn sm ghost" onClick={() => setC({ keyMap: { ...DEFAULT_KEY_MAP }, mouseMap: { ...DEFAULT_MOUSE_MAP }, mouse: { ...DEFAULT_CONTROLLER.mouse } })}>
            Reset keys and mouse
          </button>
        </details>
      </Card>
    </>
  )
}

function HelpSection() {
  return (
    <>
      <Card title="Check my connection" icon="route">
        <p className="muted" style={{ margin: '0 0 10px', fontSize: 'var(--fs-13)' }}>
          At home or away (a friend's house, a hotel, another country): see whether your PC can reach your Xbox directly and what to expect.
        </p>
        <ConnectionCheck />
      </Card>
      <Card title="Something not working?" icon="alert">
        <Field title="Report a problem" description="Describe it; a GitHub issue opens with the details filled in, for you to check and post">
          <button className="btn" onClick={() => openReportProblem()}>
            Report a problem
          </button>
        </Field>
        <Field title="Keyboard and controller shortcuts">
          <button className="btn" onClick={() => window.dispatchEvent(new Event('nx-shortcuts'))}>
            Show
          </button>
        </Field>
      </Card>
    </>
  )
}

function AboutSection() {
  const { update, toast } = useStore()
  const [info, setInfo] = useState<{ version: string } | null>(null)
  const [confirm, setConfirm] = useState(false)
  useEffect(() => {
    void nx().app.info().then(setInfo)
  }, [])
  const status =
    update.state === 'downloaded'
      ? `Version ${update.version} is ready`
      : update.state === 'downloading' || update.state === 'available'
        ? `Getting version ${update.version}…`
        : update.state === 'disabled'
          ? (update.message ?? '')
          : 'Up to date. Updates arrive by themselves.'
  return (
    <>
      <Card title="Arnav Xbox Streaming" icon="info">
        <Field title={`Version ${info?.version ?? ''}`} description={status}>
          {update.state === 'downloaded' && (
            <button className="btn primary" onClick={() => void nx().updates.install()}>
              Restart to update
            </button>
          )}
        </Field>
        <Field title="Your console pictures" description="Put Xbox pictures you're allowed to use in this folder (names in docs/BRAND_ASSETS.md); restart the app after changing them.">
          <button className="btn" onClick={() => void nx().app.openBrandFolder()}>
            Open folder
          </button>
        </Field>
        <Field title="Source code" description="Open source under the MIT license">
          <button className="btn" onClick={() => void nx().app.openExternal('https://github.com/Arnav-Dugad/nexus-remote-play')}>
            <Icon name="external" size={14} /> GitHub
          </button>
        </Field>
        <Field title="Third-party notices" description="Protocol knowledge from Greenlight, XStreaming and xal-node (MIT); FSR 1 and CAS by AMD (MIT)">
          <button className="btn" onClick={() => void nx().app.openExternal('https://github.com/Arnav-Dugad/nexus-remote-play/blob/main/THIRD_PARTY_NOTICES.md')}>
            View
          </button>
        </Field>
        <Callout tone="neutral">An independent project, not affiliated with, endorsed or sponsored by Microsoft, Xbox, NVIDIA or AMD. Xbox is a trademark of Microsoft Corporation. Nothing about how you use the app is sent anywhere.</Callout>
      </Card>
      <TransferCard />
      <Card title="Your data" icon="shield">
        <Field title="Play history" description="Kept on this PC for your stats">
          <button className="btn" onClick={() => void nx().session.clearHistory().then(() => toast({ title: 'History cleared', tone: 'ok' }))}>
            Clear
          </button>
        </Field>
        <Field title="Delete everything" description="Signs out and removes all settings, history and logs from this PC">
          <button className="btn danger" onClick={() => setConfirm(true)}>
            Delete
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
    </>
  )
}

function TransferCard() {
  const { toast, refreshHistory } = useStore()
  // Everything goes along: settings, keys, console pictures and play history.
  const opts = { images: true, history: true }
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
        Take your setup to another PC: settings, keys, console pictures and play history. Sign in there as usual; your sign-in is never put in the file.
      </p>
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
            {pending.images > 0 && <li>{plural(pending.images, 'console picture')}</li>}
            {pending.sessions > 0 && <li>{plural(pending.sessions, 'session')} of play history (added to this PC’s)</li>}
          </ul>
          <p className="faint" style={{ fontSize: 13 }}>Your settings on this PC are replaced.</p>
        </Modal>
      )}
    </Card>
  )
}


import { useEffect, useRef, useState } from 'react'
import { VideoRenderer } from '../../../engine/render/renderer'
import { slug } from '../../../shared/profiles'
import type { StreamProfileSettings } from '../../../shared/types'
import { Icon } from '../components/Icon'
import { Callout, Card, Field, InfoTip, Segmented, Select, Slider, Switch, fmt } from '../components/ui'
import { useStore } from '../lib/store'
import { measureDetail, recommendSharpness, type FrameDetail } from '../lib/sharpness'

/** Draws an animated synthetic scene that exercises scaling, sharpening and debanding. */
function startTestPattern(canvas: HTMLCanvasElement): () => void {
  const g = canvas.getContext('2d')!
  const W = canvas.width
  const H = canvas.height
  let raf = 0
  const draw = (t: number) => {
    // Smooth sky gradient (reveals banding)
    const sky = g.createLinearGradient(0, 0, 0, H * 0.62)
    sky.addColorStop(0, '#0d2238')
    sky.addColorStop(1, '#3d5f7a')
    g.fillStyle = sky
    g.fillRect(0, 0, W, H)
    // Sun with soft falloff
    const sun = g.createRadialGradient(W * 0.75, H * 0.3, 4, W * 0.75, H * 0.3, 160)
    sun.addColorStop(0, 'rgba(255,214,150,0.95)')
    sun.addColorStop(1, 'rgba(255,214,150,0)')
    g.fillStyle = sun
    g.fillRect(0, 0, W, H)
    // City silhouette with fine window detail (edges for EASU/RCAS)
    for (let i = 0; i < 26; i++) {
      const bw = 34 + ((i * 37) % 30)
      const bh = 90 + ((i * 53) % 170)
      const x = i * 50 - 10
      g.fillStyle = '#10161b'
      g.fillRect(x, H * 0.62 - bh, bw, bh)
      g.fillStyle = 'rgba(255,205,120,0.55)'
      for (let wy = H * 0.62 - bh + 8; wy < H * 0.62 - 6; wy += 9) for (let wx = x + 4; wx < x + bw - 4; wx += 7) if ((wx * 7 + wy * 3) % 5 < 2) g.fillRect(wx, wy, 3, 4)
    }
    // Road
    g.fillStyle = '#1b1e20'
    g.fillRect(0, H * 0.62, W, H * 0.38)
    g.strokeStyle = '#d9d2b6'
    g.lineWidth = 3
    g.setLineDash([40, 30])
    g.lineDashOffset = -t * 0.3
    g.beginPath()
    g.moveTo(0, H * 0.8)
    g.lineTo(W, H * 0.8)
    g.stroke()
    g.setLineDash([])
    // Moving vehicle (motion)
    const cx = ((t * 0.25) % (W + 200)) - 200
    g.fillStyle = '#b8322a'
    g.fillRect(cx, H * 0.7, 150, 34)
    g.fillStyle = '#e8eef2'
    g.fillRect(cx + 30, H * 0.67, 70, 18)
    // Resolution wedge and text (detail)
    g.strokeStyle = '#e6e6e6'
    g.lineWidth = 1
    for (let i = 0; i < 40; i++) {
      g.beginPath()
      g.moveTo(40 + i * 4, H - 130)
      g.lineTo(40 + i * 7, H - 30)
      g.stroke()
    }
    g.fillStyle = '#f2f5f3'
    g.font = '600 28px Segoe UI, sans-serif'
    g.fillText('QUALITY STUDIO · 1280×720 source', 360, H - 70)
    g.font = '14px Segoe UI, sans-serif'
    g.fillStyle = '#a9b2ae'
    g.fillText('Fine text, thin lines and smooth gradients show the effect of each filter.', 360, H - 44)
    raf = requestAnimationFrame(draw)
  }
  raf = requestAnimationFrame(draw)
  return () => cancelAnimationFrame(raf)
}

export function QualityStudio() {
  const { settings, profile, saveSettings, toast, hardware } = useStore()
  const [draft, setDraft] = useState<StreamProfileSettings>({ ...profile.settings, renderMode: 'enhanced' })
  const [split, setSplit] = useState(0.5)
  const [compare, setCompare] = useState(true)
  const [costs, setCosts] = useState<{ total: number | null; prepare: number | null; scale: number | null; sharpen: number | null; fps: number }>({ total: null, prepare: null, scale: null, sharpen: null, fps: 0 })
  const [gpuError, setGpuError] = useState<string | null>(null)
  const host = useRef<HTMLDivElement>(null)
  const renderer = useRef<VideoRenderer | null>(null)
  // A/B: A is the strength being edited, B what auto sharpness picks for this scene.
  const [ab, setAb] = useState<'a' | 'b'>('a')
  const [autoB, setAutoB] = useState<number | null>(null)
  const srcRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => setDraft({ ...profile.settings, renderMode: 'enhanced' }), [profile.id, profile.settings])

  useEffect(() => {
    const el = host.current
    if (!el) return
    const src = document.createElement('canvas')
    src.width = 1280
    src.height = 720
    srcRef.current = src
    const stop = startTestPattern(src)
    const r = new VideoRenderer(el, draft)
    r.onGpuError = setGpuError
    const stream = src.captureStream(60)
    r.setStream(stream)
    renderer.current = r
    void r.configure(draft)
    const t = setInterval(() => {
      const p = r.passCosts()
      setCosts({ total: r.renderGpuMs(), ...p, fps: r.displayFps() })
    }, 500)
    return () => {
      clearInterval(t)
      stop()
      r.destroy()
      stream.getTracks().forEach((t) => t.stop()) // the test pattern's capture track
      renderer.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    void renderer.current?.configure(ab === 'b' && autoB !== null && draft.sharpen !== 'none' ? { ...draft, sharpness: autoB } : draft)
  }, [draft, ab, autoB])
  // Auto sharpness judges the test scene the way it judges a stream (a centre crop, once a second).
  useEffect(() => {
    const samples: FrameDetail[] = []
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 144
    const g = c.getContext('2d', { willReadFrequently: true })
    const t = setInterval(() => {
      const src = srcRef.current
      if (!g || !src) return
      g.drawImage(src, Math.floor((src.width - 256) / 32) * 16, Math.floor((src.height - 144) / 2), 256, 144, 0, 0, 256, 144)
      samples.push(measureDetail(g.getImageData(0, 0, 256, 144).data, 256, 144))
      const rec = recommendSharpness(samples, src.height, Math.round(window.screen.height * devicePixelRatio))
      if (rec !== null) {
        setAutoB(rec)
        clearInterval(t)
      }
    }, 700)
    return () => clearInterval(t)
  }, [])
  useEffect(() => renderer.current?.setCompareSplit(compare ? split : -1), [compare, split])

  const set = <K extends keyof StreamProfileSettings>(k: K, v: StreamProfileSettings[K]) => setDraft((d) => ({ ...d, [k]: v }))
  const refresh = hardware?.displays.find((d) => d.primary)?.refreshHz ?? 60
  const budget = 1000 / refresh

  const save = async () => {
    if (!profile.builtIn) {
      await saveSettings((x) => ({ ...x, customProfiles: x.customProfiles.map((p) => (p.id === profile.id ? { ...p, settings: { ...p.settings, ...visualOnly(draft) } } : p)) }))
      toast({ title: `Saved to ${profile.name}`, tone: 'ok' })
    } else {
      const name = `${profile.name} (custom)`
      let id = `custom-${slug(name)}`
      let n = 2
      while (settings.customProfiles.some((p) => p.id === id)) id = `custom-${slug(name)}-${n++}`
      await saveSettings((x) => ({
        ...x,
        activeProfileId: id,
        customProfiles: [...x.customProfiles, { id, name, description: `Based on ${profile.name}, tuned in Quality Studio.`, builtIn: false, settings: { ...profile.settings, ...visualOnly(draft) } }]
      }))
      toast({ title: `Created and activated “${name}”`, body: 'Built-in profiles stay unchanged.', tone: 'ok' })
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Quality Studio</h1>
          <p>Tune GPU image enhancement against a live test scene and see the measured cost on your GPU.</p>
        </div>
        <div className="row">
          <button className="btn ghost" onClick={() => setDraft({ ...profile.settings, renderMode: 'enhanced' })}>
            Reset
          </button>
          <button className="btn primary" onClick={() => void save()}>
            <Icon name="check" size={16} /> {profile.builtIn ? 'Save as custom profile' : `Save to ${profile.name}`}
          </button>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.6fr) minmax(320px, 1fr)', alignItems: 'start' }}>
        <div className="col">
          <section className="card flush" style={{ overflow: 'hidden' }}>
            <div ref={host} style={{ position: 'relative', aspectRatio: '16 / 9', background: '#000' }} />
            <div className="row between" style={{ padding: 'var(--s3) var(--s4)' }}>
              <div className="row">
                <Switch label="Before and after comparison" checked={compare} onChange={setCompare} />
                <span className="muted" style={{ fontSize: 'var(--fs-13)' }}>Before / after</span>
                {compare && <Slider label="Comparison split position" value={split} min={0.05} max={0.95} onChange={setSplit} format={() => 'split'} />}
              </div>
              <span className="faint" style={{ fontSize: 'var(--fs-12)' }}>Left: raw bilinear · Right: processed</span>
            </div>
          </section>
          {gpuError && <Callout tone="warn">{gpuError}</Callout>}
          <Card title="Measured GPU cost" icon="cpu" actions={<InfoTip text="Measured with WebGPU timestamp queries on this PC, averaged over recent frames. Enhanced presentation also adds about one display refresh of latency." />}>
            <div className="grid cols-4">
              <div className="stat">
                <span className="value" style={{ color: costs.total !== null && costs.total > budget * 0.6 ? 'var(--warn)' : undefined }}>
                  {fmt.ms(costs.total, 2)}
                  <small>ms</small>
                </span>
                <span className="label">Total per frame</span>
              </div>
              <div className="stat">
                <span className="value">
                  {fmt.ms(costs.prepare, 2)}
                  <small>ms</small>
                </span>
                <span className="label">Prepare (colour, deband, artifacts)</span>
              </div>
              <div className="stat">
                <span className="value">
                  {fmt.ms(costs.scale, 2)}
                  <small>ms</small>
                </span>
                <span className="label">Upscale</span>
              </div>
              <div className="stat">
                <span className="value">
                  {fmt.ms(costs.sharpen, 2)}
                  <small>ms</small>
                </span>
                <span className="label">Sharpen</span>
              </div>
            </div>
            <p className="faint" style={{ fontSize: 'var(--fs-12)', marginTop: 'var(--s3)' }}>
              Frame budget at {refresh} Hz is {budget.toFixed(1)} ms. Adaptive Engine steps enhancement down automatically if it exceeds 60% of that. A dash means timestamp queries are unavailable on this GPU or driver.
            </p>
          </Card>
          <Card title="About these technologies" icon="info">
            <div className="col muted" style={{ fontSize: 'var(--fs-13)' }}>
              <p>
                <strong style={{ color: 'var(--text-1)' }}>FSR 1 (EASU + RCAS)</strong> and <strong style={{ color: 'var(--text-1)' }}>CAS</strong> are AMD's published spatial algorithms, implemented in WebGPU. They work on any modern GPU and use only the current frame.
              </p>
              <p>
                <strong style={{ color: 'var(--text-1)' }}>NVIDIA RTX Video Super Resolution</strong> runs inside the NVIDIA driver on video elements. Use a profile with Direct presentation and enable "RTX video enhancement" in the NVIDIA Control Panel or NVIDIA App. Arnav Xbox Streaming cannot measure or verify when the driver applies it.
              </p>
              <p>
                <strong style={{ color: 'var(--text-1)' }}>DLSS and frame generation</strong> need engine data (motion vectors, depth) that a compressed video stream does not contain, so they are not offered. The stream is never labelled as more than its measured resolution.
              </p>
            </div>
          </Card>
        </div>

        <div className="col">
          <Card title="Scaling" icon="layers">
            <Field title="Upscaler">
              <Segmented label="Upscaler" value={draft.upscaler} options={[{ value: 'bilinear', label: 'Bilinear' }, { value: 'lanczos', label: 'Lanczos' }, { value: 'fsr1', label: 'FSR 1' }]} onChange={(v) => set('upscaler', v)} />
            </Field>
            <Field title="Render resolution" description="Native matches your display exactly">
              <Select label="Render resolution" value={draft.outputResolution} options={[{ value: 'native', label: 'Native display' }, { value: '1080p', label: '1080p' }, { value: '1440p', label: '1440p' }, { value: '1600p', label: '1600p' }, { value: '2160p', label: '4K (2160p)' }]} onChange={(v) => set('outputResolution', v)} />
            </Field>
            <Field title="Scaling mode">
              <Segmented label="Scaling mode" value={draft.scalingMode} options={[{ value: 'fit', label: 'Fit' }, { value: 'fill', label: 'Fill' }, { value: 'stretch', label: 'Stretch' }]} onChange={(v) => set('scalingMode', v)} />
            </Field>
          </Card>
          <Card title="Sharpening" icon="sparkle">
            <Field title="Sharpener">
              <Segmented label="Sharpener" value={draft.sharpen} options={[{ value: 'none', label: 'Off' }, { value: 'cas', label: 'CAS' }, { value: 'rcas', label: 'RCAS' }]} onChange={(v) => set('sharpen', v)} />
            </Field>
            <Field title="Strength">
              <Slider label="Sharpening strength" value={draft.sharpness} min={0} max={1} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set('sharpness', v)} />
            </Field>
          </Card>
          <Card title="Auto sharpness" icon="bolt" actions={<InfoTip text="While you stream, the app looks at a small part of the picture every few seconds: how detailed it is, how much compression shows, and how far it is stretched to your display. It picks a strength for each game and refines it over your next sessions. Your profile's strength is used until then, and whenever auto sharpness is off." />}>
            <Field title="Judge each game's picture" description="Learns a sharpening strength per game while you stream">
              <Switch label="Auto sharpness" checked={settings.autoSharpness.on} onChange={(v) => void saveSettings((x) => ({ ...x, autoSharpness: { ...x.autoSharpness, on: v } }))} />
            </Field>
            <Field title="A/B on this scene" description={autoB === null ? 'Judging the test scene…' : `B is what auto picks for this scene on your display`}>
              <Segmented
                label="Compare sharpness"
                value={ab}
                options={[
                  { value: 'a', label: `A · ${Math.round(draft.sharpness * 100)}%` },
                  { value: 'b', label: autoB === null ? 'B · …' : `B · Auto ${Math.round(autoB * 100)}%` }
                ]}
                onChange={(v) => autoB !== null && setAb(v)}
              />
            </Field>
            {ab === 'b' && autoB !== null && autoB !== draft.sharpness && (
              <button className="btn sm" onClick={() => { set('sharpness', autoB); setAb('a') }}>
                Use B as this profile's strength
              </button>
            )}
            <LearnedGames />
          </Card>
          <Card title="Clean-up" icon="eye">
            <Field title="Artifact reduction" description="Edge-preserving smoothing of blocking">
              <Switch label="Artifact reduction" checked={draft.artifactReduction} onChange={(v) => set('artifactReduction', v)} />
            </Field>
            {draft.artifactReduction && <Slider label="Artifact reduction strength" value={draft.artifactStrength} min={0} max={1} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set('artifactStrength', v)} />}
            <Field title="Debanding" description="Smooths gradient steps">
              <Switch label="Debanding" checked={draft.deband} onChange={(v) => set('deband', v)} />
            </Field>
            {draft.deband && <Slider label="Deband strength" value={draft.debandStrength} min={0} max={1} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set('debandStrength', v)} />}
          </Card>
          <Card title="Colour" icon="sliders">
            <Field title="Brightness">
              <Slider label="Brightness" value={draft.brightness} min={-0.5} max={0.5} format={(v) => (v > 0 ? `+${v.toFixed(2)}` : v.toFixed(2))} onChange={(v) => set('brightness', v)} />
            </Field>
            <Field title="Contrast">
              <Slider label="Contrast" value={draft.contrast} min={0.5} max={1.5} format={(v) => v.toFixed(2)} onChange={(v) => set('contrast', v)} />
            </Field>
            <Field title="Saturation">
              <Slider label="Saturation" value={draft.saturation} min={0} max={2} format={(v) => v.toFixed(2)} onChange={(v) => set('saturation', v)} />
            </Field>
            <Field title="Gamma">
              <Slider label="Gamma" value={draft.gamma} min={0.7} max={1.4} format={(v) => v.toFixed(2)} onChange={(v) => set('gamma', v)} />
            </Field>
            <Field title="Colour range" description="Fix washed-out blacks">
              <Segmented label="Colour range" value={draft.colorRange} options={[{ value: 'auto', label: 'Auto' }, { value: 'expand-limited', label: 'Expand' }]} onChange={(v) => set('colorRange', v)} />
            </Field>
          </Card>
          {settings.activeProfileId && profile.settings.renderMode === 'direct' && (
            <Callout tone="info">The active profile uses Direct presentation (no GPU pass). Saving here creates a custom profile with enhancement enabled.</Callout>
          )}
        </div>
      </div>
    </div>
  )
}

/** Only the visual fields edited in the studio are saved; network/stream fields stay as the profile had them. */
function visualOnly(d: StreamProfileSettings): Partial<StreamProfileSettings> {
  const { upscaler, sharpen, sharpness, outputResolution, scalingMode, colorRange, brightness, contrast, saturation, gamma, deband, debandStrength, artifactReduction, artifactStrength } = d
  return { renderMode: 'enhanced', upscaler, sharpen, sharpness, outputResolution, scalingMode, colorRange, brightness, contrast, saturation, gamma, deband, debandStrength, artifactReduction, artifactStrength }
}

/** Strengths auto sharpness has learned, one row per game, each with Forget. */
function LearnedGames() {
  const { settings, saveSettings } = useStore()
  const games = Object.entries(settings.autoSharpness.games).sort((a, b) => a[1].name.localeCompare(b[1].name))
  if (!games.length) return <p className="faint" style={{ fontSize: 'var(--fs-12)', margin: 0 }}>Nothing learned yet: stream a game with GPU enhancement and it appears here.</p>
  return (
    <ul className="learned-list" aria-label="Learned per game">
      {games.map(([id, g]) => (
        <li key={id}>
          <span className="learned-name">{g.name}</span>
          <span className="learned-val">{Math.round(g.value * 100)}%</span>
          <span className="faint">
            {g.sessions} session{g.sessions === 1 ? '' : 's'}
          </span>
          <button
            className="btn sm ghost"
            aria-label={`Forget ${g.name}`}
            onClick={() =>
              void saveSettings((x) => {
                const next = { ...x.autoSharpness.games }
                delete next[id]
                return { ...x, autoSharpness: { ...x.autoSharpness, games: next } }
              })
            }
          >
            Forget
          </button>
        </li>
      ))}
    </ul>
  )
}

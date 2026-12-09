import { useEffect, useId, useState, type CSSProperties } from 'react'
import { ButtonBit, type GamepadState } from '../../../engine/protocol/inputPacket'

/**
 * Brand asset slots.
 *
 * Official product images and logos are NOT bundled with NEXUS. If you hold a licence to use them,
 * drop the files into `src/renderer/public/brand/` with the names below (see the README there) and
 * rebuild; every screen picks them up automatically. Otherwise NEXUS uses its own original artwork.
 */
export type BrandSlot =
  | 'console-series-x'
  | 'console-series-s'
  | 'console-xbox-one'
  | 'controller'
  | 'logo-platform'
  | 'logo-account'
  | 'hero-background'
  | 'hero-series-x'
  | 'hero-series-s'
  | 'tile-controls'
  | 'tile-quality'
  | 'tile-network'
  | 'tile-consoles'
  /** The Xbox button's logo (a shape on a transparent background; drawn in the button's colour). */
  | 'xbox-button'

const EXTENSIONS = ['svg', 'png', 'webp', 'jpg']
const cache = new Map<BrandSlot, Promise<string | null>>()

function probe(slot: BrandSlot): Promise<string | null> {
  let p = cache.get(slot)
  if (!p) {
    p = (async () => {
      // User folder (<userData>/brand, survives updates) first, then files bundled at build time.
      const candidates = [...EXTENSIONS.map((e) => `nexus-brand://asset/${slot}.${e}`), ...EXTENSIONS.map((e) => `brand/${slot}.${e}`)]
      for (const url of candidates) {
        const ok = await new Promise<boolean>((resolve) => {
          const img = new Image()
          img.onload = () => resolve(img.naturalWidth > 0)
          img.onerror = () => resolve(false)
          img.src = url
        })
        if (ok) return url
      }
      return null
    })()
    cache.set(slot, p)
  }
  return p
}

export function useBrandAsset(slot: BrandSlot | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    if (slot) void probe(slot).then((u) => live && setUrl(u))
    return () => {
      live = false
    }
  }, [slot])
  return url
}

export type ConsoleKind = 'tower' | 'compact' | 'classic'

export function consoleKind(consoleType: string): ConsoleKind {
  if (/SeriesX/i.test(consoleType)) return 'tower'
  if (/SeriesS/i.test(consoleType)) return 'compact'
  return 'classic'
}

const SLOT_FOR_KIND: Record<ConsoleKind, BrandSlot> = { tower: 'console-series-x', compact: 'console-series-s', classic: 'console-xbox-one' }

/** Console visual: licensed product image if provided, original illustration otherwise. */
export function ConsoleVisual({ consoleType, on, size = 200, glow = true, style }: { consoleType: string; on: boolean; size?: number; glow?: boolean; style?: CSSProperties }) {
  const kind = consoleKind(consoleType)
  const img = useBrandAsset(SLOT_FOR_KIND[kind])
  return (
    <div style={{ position: 'relative', width: size, height: size, display: 'grid', placeItems: 'center', flex: 'none', ...style }} aria-hidden>
      {glow && (
        <div
          style={{
            position: 'absolute',
            inset: '10%',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(255,255,255,0.07), transparent 65%)',
            filter: 'blur(8px)'
          }}
        />
      )}
      {img ? (
        <img
          src={img}
          alt=""
          draggable={false}
          style={{ position: 'absolute', inset: '4%', width: '92%', height: '92%', objectFit: 'contain', filter: 'drop-shadow(0 18px 28px rgba(0,0,0,0.6))' }}
        />
      ) : (
        <ConsoleIllustration kind={kind} on={on} size={size} />
      )}
    </div>
  )
}

/** Original console illustrations (generic hardware forms; no trademarks or logos). */
export function ConsoleIllustration({ kind, on, size = 200 }: { kind: ConsoleKind; on: boolean; size?: number }) {
  const id = useId().replace(/:/g, '')
  const led = on ? '#2fb872' : '#3b4344'
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" style={{ position: 'relative', overflow: 'visible' }}>
      <defs>
        <linearGradient id={`${id}body`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#0c0f10" />
          <stop offset="0.55" stopColor="#1b2021" />
          <stop offset="1" stopColor="#101314" />
        </linearGradient>
        <linearGradient id={`${id}side`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#202627" />
          <stop offset="1" stopColor="#0b0d0e" />
        </linearGradient>
        <radialGradient id={`${id}vent`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor={on ? '#1e4a33' : '#141819'} />
          <stop offset="1" stopColor="#070909" />
        </radialGradient>
        <pattern id={`${id}holes`} width="5" height="5" patternUnits="userSpaceOnUse">
          <circle cx="2.5" cy="2.5" r="1.15" fill="#030404" />
        </pattern>
        <pattern id={`${id}holes2`} width="4.4" height="4.4" patternUnits="userSpaceOnUse">
          <circle cx="2.2" cy="2.2" r="1" fill="#e9eeec" opacity="0.85" />
        </pattern>
        <radialGradient id={`${id}shadow`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#000" stopOpacity="0.75" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <filter id={`${id}ledglow`} x="-200%" y="-200%" width="500%" height="500%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>

      {kind === 'tower' && (
        <g>
          <ellipse cx="100" cy="184" rx="52" ry="7" fill={`url(#${id}shadow)`} />
          {/* side face for depth */}
          <path d="M134 28 L144 22 L144 172 L134 180 Z" fill={`url(#${id}side)`} />
          <rect x="60" y="28" width="76" height="152" rx="5" fill={`url(#${id}body)`} stroke="#2a3132" strokeWidth="0.8" />
          {/* top surface */}
          <path d="M60 30 Q60 22 68 22 L144 22 L136 30 Z" fill="#1d2324" />
          <ellipse cx="102" cy="26" rx="30" ry="3.6" fill={`url(#${id}vent)`} />
          <ellipse cx="102" cy="26" rx="30" ry="3.6" fill={`url(#${id}holes)`} opacity="0.9" />
          {/* rim light */}
          <rect x="61" y="29" width="1.2" height="148" rx="0.6" fill="#ffffff" opacity="0.08" />
          {/* front details */}
          <rect x="68" y="164" width="14" height="2.2" rx="1.1" fill="#0a0c0d" />
          <circle cx="70" cy="40" r="2.6" fill={led} />
          {on && <circle cx="70" cy="40" r="3.4" fill={led} filter={`url(#${id}ledglow)`} opacity="0.9" />}
        </g>
      )}

      {kind === 'compact' && (
        <g>
          <ellipse cx="100" cy="164" rx="66" ry="7" fill={`url(#${id}shadow)`} />
          <path d="M146 74 L156 68 L156 146 L146 154 Z" fill="#c9cfcd" />
          <rect x="44" y="74" width="104" height="80" rx="5" fill="#eef1f0" stroke="#d3d9d7" strokeWidth="0.8" />
          <path d="M44 76 Q44 68 52 68 L156 68 L148 74 Z" fill="#f7f9f8" />
          <circle cx="118" cy="112" r="24" fill="#0f1213" />
          <circle cx="118" cy="112" r="24" fill={`url(#${id}holes2)`} opacity="0.12" />
          <circle cx="118" cy="112" r="24" fill="none" stroke="#1d2223" strokeWidth="1.2" />
          <rect x="52" y="142" width="12" height="2" rx="1" fill="#c0c7c5" />
          <circle cx="56" cy="84" r="2.4" fill={on ? '#2fb872' : '#b9c0be'} />
          {on && <circle cx="56" cy="84" r="3.2" fill="#2fb872" filter={`url(#${id}ledglow)`} opacity="0.9" />}
        </g>
      )}

      {kind === 'classic' && (
        <g>
          <ellipse cx="100" cy="150" rx="78" ry="7" fill={`url(#${id}shadow)`} />
          <path d="M168 92 L176 86 L176 132 L168 140 Z" fill={`url(#${id}side)`} />
          <rect x="24" y="92" width="146" height="48" rx="4" fill={`url(#${id}body)`} stroke="#2a3132" strokeWidth="0.8" />
          <path d="M24 94 Q24 86 32 86 L176 86 L170 92 Z" fill="#1c2122" />
          <rect x="24" y="92" width="62" height="48" rx="4" fill="#0b0d0e" opacity="0.65" />
          <path d="M30 98 h50 M30 104 h50 M30 110 h50 M30 116 h50 M30 122 h50 M30 128 h50" stroke="#1c2122" strokeWidth="1.4" />
          <circle cx="158" cy="104" r="2.6" fill={led} />
          {on && <circle cx="158" cy="104" r="3.4" fill={led} filter={`url(#${id}ledglow)`} opacity="0.9" />}
        </g>
      )}
    </svg>
  )
}

/**
 * Interactive controller diagram (original artwork, standard twin-stick layout). Shows live input:
 * pressed buttons light up, sticks move, triggers fill.
 */
export function ControllerDiagram({ state, width = 420 }: { state: GamepadState | null; width?: number }) {
  const id = useId().replace(/:/g, '')
  const xboxLogo = useBrandAsset('xbox-button')
  const on = (b: keyof typeof ButtonBit) => !!state && (state.buttons & ButtonBit[b]) !== 0
  const accent = '#2fb872'
  const btnFill = (b: keyof typeof ButtonBit) => (on(b) ? accent : '#1c2122')
  const btnText = (b: keyof typeof ButtonBit) => (on(b) ? '#06110b' : '#a9b2ae')
  const lt = state?.lt ?? 0
  const rt = state?.rt ?? 0
  // Plain render helpers (not components) so React keeps the same SVG nodes on every input frame.
  const stick = ({ cx, cy, x, y, pressed }: { cx: number; cy: number; x: number; y: number; pressed: boolean }) => (
    <g>
      <circle cx={cx} cy={cy} r="19" fill="#0a0c0d" stroke="#262c2d" />
      <circle cx={cx + x * 9} cy={cy - y * 9} r="13" fill={pressed ? accent : '#202627'} stroke={pressed ? accent : '#353c3d'} strokeWidth="1.2" />
      <circle cx={cx + x * 9} cy={cy - y * 9} r="8" fill="none" stroke={pressed ? '#06110b' : '#2e3536'} strokeWidth="1" />
    </g>
  )
  const face = ({ b, cx, cy }: { b: 'A' | 'B' | 'X' | 'Y'; cx: number; cy: number }) => (
    <g>
      <circle cx={cx} cy={cy} r="9" fill={btnFill(b)} stroke={on(b) ? accent : '#2e3536'} />
      <text x={cx} y={cy + 3.6} textAnchor="middle" fontSize="10" fontWeight="700" fill={btnText(b)} fontFamily="Segoe UI, sans-serif">
        {b}
      </text>
    </g>
  )
  return (
    <div style={{ position: 'relative', width, maxWidth: '100%' }}>
      <svg viewBox="0 0 300 200" width="100%" role="img" aria-label="Controller input diagram" style={{ display: 'block', position: 'relative' }}>
        <defs>
          <linearGradient id={`${id}shell`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1a1f20" />
            <stop offset="1" stopColor="#0e1112" />
          </linearGradient>
        </defs>
        {/* triggers */}
        <rect x="58" y="14" width="46" height="16" rx="7" fill="#0f1213" stroke="#262c2d" />
        <rect x="58" y="14" width={46 * lt} height="16" rx="7" fill={accent} opacity="0.9" />
        <text x="81" y="25.5" textAnchor="middle" fontSize="9" fill={lt > 0.5 ? '#06110b' : '#a9b2ae'} fontFamily="Segoe UI, sans-serif" fontWeight="600">
          LT
        </text>
        <rect x="196" y="14" width="46" height="16" rx="7" fill="#0f1213" stroke="#262c2d" />
        <rect x={242 - 46 * rt} y="14" width={46 * rt} height="16" rx="7" fill={accent} opacity="0.9" />
        <text x="219" y="25.5" textAnchor="middle" fontSize="9" fill={rt > 0.5 ? '#06110b' : '#a9b2ae'} fontFamily="Segoe UI, sans-serif" fontWeight="600">
          RT
        </text>
        {/* bumpers */}
        <path d="M54 44 Q60 34 84 34 L108 36 L106 44 Z" fill={btnFill('LeftShoulder')} stroke="#2e3536" />
        <path d="M246 44 Q240 34 216 34 L192 36 L194 44 Z" fill={btnFill('RightShoulder')} stroke="#2e3536" />
        {/* shell */}
        <path
          d="M78 44 L222 44 Q262 44 272 86 L286 150 Q292 182 266 186 Q248 188 232 164 L214 138 Q206 130 194 130 L106 130 Q94 130 86 138 L68 164 Q52 188 34 186 Q8 182 14 150 L28 86 Q38 44 78 44 Z"
          fill={`url(#${id}shell)`}
          stroke="#2a3132"
          strokeWidth="1.2"
        />
        <path d="M78 46 L222 46" stroke="#ffffff" strokeOpacity="0.06" />
        {/* centre buttons */}
        <circle cx="150" cy="66" r="11" fill={btnFill('Nexus')} stroke={on('Nexus') ? accent : '#2e3536'} />
        {xboxLogo ? (
          <image href={xboxLogo} x="143" y="59" width="14" height="14" style={{ filter: on('Nexus') ? 'brightness(0)' : 'brightness(0.6)' }} />
        ) : (
          <circle cx="150" cy="66" r="5" fill="none" stroke={on('Nexus') ? '#06110b' : '#4a5253'} strokeWidth="1.4" />
        )}
        <rect x="124" y="84" width="12" height="7" rx="3.5" fill={btnFill('View')} stroke="#2e3536" />
        <rect x="164" y="84" width="12" height="7" rx="3.5" fill={btnFill('Menu')} stroke="#2e3536" />
        {/* sticks: offset layout */}
        {stick({ cx: 86, cy: 80, x: state?.lx ?? 0, y: state?.ly ?? 0, pressed: on('LeftThumb') })}
        {stick({ cx: 182, cy: 112, x: state?.rx ?? 0, y: state?.ry ?? 0, pressed: on('RightThumb') })}
        {/* d-pad */}
        <g transform="translate(118 112)">
          <rect x="-6" y="-19" width="12" height="38" rx="2.5" fill="#0f1213" stroke="#2e3536" />
          <rect x="-19" y="-6" width="38" height="12" rx="2.5" fill="#0f1213" stroke="#2e3536" />
          <rect x="-5" y="-18" width="10" height="12" rx="2" fill={on('DPadUp') ? accent : 'transparent'} />
          <rect x="-5" y="6" width="10" height="12" rx="2" fill={on('DPadDown') ? accent : 'transparent'} />
          <rect x="-18" y="-5" width="12" height="10" rx="2" fill={on('DPadLeft') ? accent : 'transparent'} />
          <rect x="6" y="-5" width="12" height="10" rx="2" fill={on('DPadRight') ? accent : 'transparent'} />
        </g>
        {/* face buttons */}
        {face({ b: 'Y', cx: 216, cy: 62 })}
        {face({ b: 'X', cx: 198, cy: 80 })}
        {face({ b: 'B', cx: 234, cy: 80 })}
        {face({ b: 'A', cx: 216, cy: 98 })}
      </svg>
    </div>
  )
}

/** Decorative backdrop: licensed hero image if provided, otherwise layered light and a fine grid. */
export function HeroBackdrop({ tone = 'ok' }: { tone?: 'ok' | 'warn' | 'idle' }) {
  const img = useBrandAsset('hero-background')
  const c = tone === 'ok' ? '47,184,114' : tone === 'warn' ? '224,173,58' : '120,130,128'
  return (
    <div aria-hidden style={{ position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: 'inherit', pointerEvents: 'none' }}>
      {img && (
        <img
          src={img}
          alt=""
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: '70% 50%', opacity: 0.32, filter: 'blur(3px) saturate(0.85)', transform: 'scale(1.04)' }}
        />
      )}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: img
            ? `linear-gradient(90deg, rgba(11,13,14,0.97) 0%, rgba(11,13,14,0.85) 45%, rgba(11,13,14,0.35) 100%), radial-gradient(520px 320px at 78% 45%, rgba(${c},0.14), transparent 70%)`
            : `radial-gradient(520px 320px at 78% 45%, rgba(${c},0.16), transparent 70%), radial-gradient(700px 300px at 0% 0%, rgba(255,255,255,0.035), transparent 60%)`
        }}
      />
      {!img && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: 'linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px)',
            backgroundSize: '32px 32px',
            maskImage: 'radial-gradient(600px 300px at 75% 50%, black, transparent 75%)'
          }}
        />
      )}
    </div>
  )
}

/**
 * The Xbox button's mark in the current text colour: the licensed logo when one is in the brand
 * folder (slot "xbox-button"), otherwise an original circle-and-cross glyph.
 */
export function XboxButtonMark({ size = 16 }: { size?: number }) {
  const logo = useBrandAsset('xbox-button')
  // An image, not a CSS mask: masks only accept same-origin images and brand pictures come from
  // the app's own nexus-brand: scheme. The logo is white.
  if (logo) return <img className="xbox-mark" src={logo} alt="" aria-hidden width={size} height={size} draggable={false} />
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M7.5 7.5l9 9M16.5 7.5l-9 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react'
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
 * An Xbox Series controller, drawn to its real proportions and layout, that shows live input:
 * buttons light up, sticks move, triggers fill as they are squeezed. Original artwork; the Xbox
 * button shows the user's own logo when one is in the brand folder (slot "xbox-button").
 */
export function ControllerDiagram({ state, width = 420 }: { state: GamepadState | null; width?: number }) {
  const id = useId().replace(/:/g, '')
  const xboxLogo = useBrandAsset('xbox-button')
  const on = (b: keyof typeof ButtonBit) => !!state && (state.buttons & ButtonBit[b]) !== 0
  const accent = '#2fb872'
  const lt = state?.lt ?? 0
  const rt = state?.rt ?? 0
  const u = (n: string) => `url(#${id}${n})`
  // Shell outline (left half mirrored): top edge, shoulder, outer edge, grip, inner curve.
  const body =
    'M300 70 C250 70 215 60 172 60 C118 60 84 80 66 122 C49 164 33 246 29 302 C25 352 40 394 84 400 C120 404 144 384 164 360 C184 338 208 330 248 328 L352 328 C392 330 416 338 436 360 C456 384 480 404 516 400 C560 394 575 352 571 302 C567 246 551 164 534 122 C516 80 482 60 428 60 C385 60 350 70 300 70 Z'
  const leftTrigger = 'M132 68 C146 44 176 34 212 34 C230 34 242 39 244 48 L243 60 C220 58 190 59 162 63 Z'
  const rightTrigger = 'M468 68 C454 44 424 34 388 34 C370 34 358 39 356 48 L357 60 C380 58 410 59 438 63 Z'
  const leftBumper = 'M70 118 C82 82 112 58 168 52 C200 49 232 50 254 56 C258 57 259 62 256 66 L250 74 C226 68 198 67 170 69 C124 72 98 92 86 124 Z'
  const rightBumper = 'M530 118 C518 82 488 58 432 52 C400 49 368 50 346 56 C342 57 341 62 344 66 L350 74 C374 68 402 67 430 69 C476 72 502 92 514 124 Z'
  const stick = (cx: number, cy: number, x: number, y: number, pressed: boolean) => {
    const sx = cx + x * 13
    const sy = cy - y * 13
    return (
      <g>
        <circle cx={cx} cy={cy} r="47" fill="#060607" />
        <circle cx={cx} cy={cy} r="47" fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="1.5" />
        <circle cx={sx} cy={sy + 3} r="35" fill="rgba(0,0,0,0.6)" />
        <circle cx={sx} cy={sy} r="35" fill={pressed ? accent : u('cap')} />
        <circle cx={sx} cy={sy} r="35" fill="none" stroke={pressed ? '#bff5d6' : 'rgba(255,255,255,0.10)'} strokeWidth="1.2" />
        <circle cx={sx} cy={sy} r="31" fill="none" stroke={pressed ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.05)'} strokeWidth="3" strokeDasharray="1.6 2.4" />
        <circle cx={sx} cy={sy} r="24" fill={pressed ? '#25a463' : u('dish')} />
      </g>
    )
  }
  const FACE = { A: '#5dc21e', B: '#f0423c', X: '#3f8ff7', Y: '#f5c518' } as const
  const face = (b: keyof typeof FACE, cx: number, cy: number) => (
    <g>
      <circle cx={cx} cy={cy + 2.5} r="19.5" fill="rgba(0,0,0,0.55)" />
      <circle cx={cx} cy={cy} r="19.5" fill={on(b) ? FACE[b] : u('btn')} />
      <circle cx={cx} cy={cy} r="19.5" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
      <text x={cx} y={cy + 7} textAnchor="middle" fontSize="20" fontWeight="700" fill={on(b) ? '#0b0b0c' : FACE[b]} fontFamily="Segoe UI, sans-serif">
        {b}
      </text>
    </g>
  )
  const dpadArm = (pressed: boolean, d: string) => <path d={d} fill={pressed ? accent : 'transparent'} />
  const small = (cx: number, cy: number, pressed: boolean, glyph: ReactNode) => (
    <g>
      <circle cx={cx} cy={cy + 1.5} r="11.5" fill="rgba(0,0,0,0.6)" />
      <circle cx={cx} cy={cy} r="11.5" fill={pressed ? accent : u('btn')} stroke="rgba(255,255,255,0.12)" />
      <g stroke={pressed ? '#06110b' : '#9aa0a3'} strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {glyph}
      </g>
    </g>
  )
  return (
    <div className="controller-art" style={{ width, maxWidth: '100%' }}>
      <svg viewBox="0 0 600 430" width="100%" role="img" aria-label="Xbox controller showing live input" style={{ display: 'block' }}>
        <defs>
          <radialGradient id={`${id}body`} cx="0.5" cy="0.22" r="0.85">
            <stop offset="0" stopColor="#2b2d30" />
            <stop offset="0.45" stopColor="#17181a" />
            <stop offset="1" stopColor="#09090a" />
          </radialGradient>
          <linearGradient id={`${id}rim`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="rgba(255,255,255,0.22)" />
            <stop offset="0.35" stopColor="rgba(255,255,255,0.05)" />
            <stop offset="1" stopColor="rgba(255,255,255,0)" />
          </linearGradient>
          <linearGradient id={`${id}shoulder`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#303235" />
            <stop offset="1" stopColor="#141516" />
          </linearGradient>
          <radialGradient id={`${id}cap`} cx="0.42" cy="0.36" r="0.75">
            <stop offset="0" stopColor="#3a3c40" />
            <stop offset="0.7" stopColor="#1b1c1e" />
            <stop offset="1" stopColor="#0d0d0e" />
          </radialGradient>
          <radialGradient id={`${id}dish`} cx="0.5" cy="0.62" r="0.7">
            <stop offset="0" stopColor="#26282b" />
            <stop offset="1" stopColor="#111214" />
          </radialGradient>
          <radialGradient id={`${id}btn`} cx="0.45" cy="0.32" r="0.8">
            <stop offset="0" stopColor="#323438" />
            <stop offset="1" stopColor="#101112" />
          </radialGradient>
          <radialGradient id={`${id}glow`} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="rgba(255,255,255,0.9)" />
            <stop offset="1" stopColor="rgba(255,255,255,0)" />
          </radialGradient>
          <pattern id={`${id}tex`} width="7" height="7" patternUnits="userSpaceOnUse">
            <circle cx="3.5" cy="3.5" r="1.1" fill="rgba(255,255,255,0.07)" />
          </pattern>
          <clipPath id={`${id}clip`}>
            <path d={body} />
          </clipPath>
          <clipPath id={`${id}ltc`}>
            <path d={leftTrigger} />
          </clipPath>
          <clipPath id={`${id}rtc`}>
            <path d={rightTrigger} />
          </clipPath>
          <filter id={`${id}soft`} x="-20%" y="-20%" width="140%" height="160%">
            <feGaussianBlur stdDeviation="14" />
          </filter>
        </defs>

        {/* floor shadow */}
        <ellipse cx="300" cy="404" rx="250" ry="18" fill="rgba(0,0,0,0.55)" filter={`url(#${id}soft)`} />

        {/* triggers, behind the shell; they fill from the bottom as they are squeezed */}
        <path d={leftTrigger} fill={u('shoulder')} stroke="rgba(255,255,255,0.08)" />
        <rect x="120" y={62 - 30 * lt} width="130" height={30 * lt} fill={accent} opacity="0.85" clipPath={u('ltc')} />
        <path d={rightTrigger} fill={u('shoulder')} stroke="rgba(255,255,255,0.08)" />
        <rect x="350" y={62 - 30 * rt} width="130" height={30 * rt} fill={accent} opacity="0.85" clipPath={u('rtc')} />

        {/* shell */}
        <path d={body} fill={u('body')} />
        <g clipPath={u('clip')}>
          {/* textured grips */}
          <ellipse cx="66" cy="338" rx="64" ry="104" fill={u('tex')} />
          <ellipse cx="534" cy="338" rx="64" ry="104" fill={u('tex')} />
          {/* raised centre where the Xbox button sits */}
          <ellipse cx="300" cy="122" rx="110" ry="62" fill="rgba(255,255,255,0.035)" filter={`url(#${id}soft)`} />
        </g>
        <path d={body} fill="none" stroke={u('rim')} strokeWidth="2" />

        {/* bumpers */}
        <path d={leftBumper} fill={on('LeftShoulder') ? accent : u('shoulder')} stroke="rgba(255,255,255,0.12)" />
        <path d={rightBumper} fill={on('RightShoulder') ? accent : u('shoulder')} stroke="rgba(255,255,255,0.12)" />

        {/* Xbox button */}
        {on('Nexus') && <circle cx="300" cy="118" r="44" fill={u('glow')} opacity="0.35" />}
        <circle cx="300" cy="118" r="29" fill="#070708" />
        <circle cx="300" cy="118" r="25" fill={u('btn')} stroke="rgba(255,255,255,0.14)" />
        {xboxLogo ? (
          <image href={xboxLogo} x="286" y="104" width="28" height="28" style={{ opacity: on('Nexus') ? 1 : 0.75 }} />
        ) : (
          <g stroke={on('Nexus') ? '#ffffff' : '#c8cccf'} strokeWidth="2.6" fill="none" strokeLinecap="round">
            <circle cx="300" cy="118" r="12" />
            <path d="M293 111l14 14M307 111l-14 14" />
          </g>
        )}

        {/* View, Share, Menu */}
        {small(250, 170, on('View'), (
          <>
            <rect x="243.5" y="164" width="8" height="6.5" rx="1.2" />
            <rect x="248" y="168.5" width="8" height="6.5" rx="1.2" />
          </>
        ))}
        {small(350, 170, on('Menu'), <path d="M344.5 165.5h11M344.5 170h11M344.5 174.5h11" />)}
        <rect x="289" y="194" width="22" height="11" rx="5.5" fill={u('btn')} stroke="rgba(255,255,255,0.12)" />
        <path d="M300 197v5M297.5 199l2.5-2.5 2.5 2.5" stroke="#9aa0a3" strokeWidth="1.2" fill="none" strokeLinecap="round" />

        {/* sticks: offset, left high and right low */}
        {stick(178, 168, state?.lx ?? 0, state?.ly ?? 0, on('LeftThumb'))}
        {stick(362, 262, state?.rx ?? 0, state?.ry ?? 0, on('RightThumb'))}

        {/* hybrid d-pad: a faceted dish with a cross */}
        <g>
          <circle cx="238" cy="262" r="43" fill="#060607" />
          <circle cx="238" cy="262" r="39" fill={u('dish')} stroke="rgba(255,255,255,0.08)" />
          {Array.from({ length: 16 }, (_, i) => {
            const a = (i / 16) * Math.PI * 2
            return <line key={i} x1={238 + Math.cos(a) * 30} y1={262 + Math.sin(a) * 30} x2={238 + Math.cos(a) * 38} y2={262 + Math.sin(a) * 38} stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
          })}
          <path d="M228 230h20a3 3 0 0 1 3 3v19h19a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3h-19v19a3 3 0 0 1-3 3h-20a3 3 0 0 1-3-3v-19h-19a3 3 0 0 1-3-3v-14a3 3 0 0 1 3-3h19v-19a3 3 0 0 1 3-3z" fill={u('btn')} stroke="rgba(255,255,255,0.14)" />
          {dpadArm(on('DPadUp'), 'M229 232h18v20h-18z')}
          {dpadArm(on('DPadDown'), 'M229 272h18v20h-18z')}
          {dpadArm(on('DPadLeft'), 'M207 253h20v18h-20z')}
          {dpadArm(on('DPadRight'), 'M249 253h20v18h-20z')}
          <circle cx="238" cy="262" r="5" fill="rgba(0,0,0,0.35)" />
        </g>

        {/* A B X Y */}
        {face('Y', 438, 128)}
        {face('X', 400, 166)}
        {face('B', 476, 166)}
        {face('A', 438, 204)}

        {/* expansion port */}
        <rect x="286" y="318" width="28" height="7" rx="2" fill="#050505" stroke="rgba(255,255,255,0.06)" />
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

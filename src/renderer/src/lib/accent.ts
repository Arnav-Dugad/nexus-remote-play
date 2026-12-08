/**
 * The interface accent from an Xbox profile colour, adjusted in OKLCH so it stays readable:
 * white text on accent buttons and accent text on the darkest and lightest surfaces both reach
 * WCAG AA (4.5:1). Hue is kept; only lightness (and chroma, when out of sRGB gamut) changes.
 */

type RGB = [number, number, number]

const hexToRgb = (hex: string): RGB | null => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
const toHex = (c: RGB) => `#${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const unlin = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)

function rgbToOklch([r, g, b]: RGB): [number, number, number] {
  const [R, G, B] = [lin(r), lin(g), lin(b)]
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [L, Math.hypot(a, bb), Math.atan2(bb, a)]
}

function oklchToRgb(L: number, C: number, h: number): { rgb: RGB; inGamut: boolean } {
  const a = C * Math.cos(h)
  const b = C * Math.sin(h)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lr = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
  const inGamut = [lr, lg, lb].every((v) => v >= -1e-4 && v <= 1 + 1e-4)
  return { rgb: [unlin(Math.max(0, lr)), unlin(Math.max(0, lg)), unlin(Math.max(0, lb))], inGamut }
}

/** The colour at this lightness, reducing chroma until it fits in sRGB. */
function fit(L: number, C: number, h: number): RGB {
  for (let c = C; c >= 0; c -= 0.005) {
    const r = oklchToRgb(L, c, h)
    if (r.inGamut) return r.rgb
  }
  return oklchToRgb(L, 0, h).rgb
}

const luminance = ([r, g, b]: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
/** WCAG contrast ratio between two colours. */
export function contrast(a: string, b: string): number {
  const x = hexToRgb(a)
  const y = hexToRgb(b)
  if (!x || !y) return 0
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p)
  return (hi + 0.05) / (lo + 0.05)
}

/** The darkest and lightest surfaces accent text sits on (tokens.css). */
export const SURFACES = ['#0e0e0e', '#2a2a2a']

export interface AccentPalette {
  accent: string
  hover: string
  press: string
  text: string
  soft: string
  line: string
  /** "r, g, b" of the accent text, for rgba() in CSS. */
  rgb: string
}

export function accentPalette(hex: string): AccentPalette | null {
  const base = hexToRgb(hex)
  if (!base) return null
  const [L0, C, h] = rgbToOklch(base)
  const at = (L: number) => toHex(fit(L, C, h))

  // Button colour: as close to the profile colour as possible with white text at 4.5:1 or more.
  let La = Math.min(L0, 0.62)
  while (La > 0.2 && contrast('#ffffff', at(La)) < 4.6) La -= 0.005
  const accent = at(La)
  // Hover lighter when that still reads; otherwise a touch darker. Press always darker.
  const hover = contrast('#ffffff', at(La + 0.03)) >= 4.5 ? at(La + 0.03) : at(La - 0.03)
  const press = at(La - 0.06)

  // Text and icons on dark surfaces: lighten until it reads on the lightest surface.
  let Lt = Math.max(L0, 0.72)
  while (Lt < 0.98 && SURFACES.some((s) => contrast(at(Lt), s) < 4.6)) Lt += 0.005
  const textRgb = fit(Lt, C, h)
  const text = toHex(textRgb)
  const rgb = textRgb.map((v) => Math.round(v * 255)).join(', ')
  return { accent, hover, press, text, soft: `rgba(${rgb}, 0.12)`, line: `rgba(${rgb}, 0.4)`, rgb }
}

const VARS: [keyof AccentPalette, string][] = [
  ['accent', '--accent'],
  ['hover', '--accent-hover'],
  ['press', '--accent-press'],
  ['text', '--accent-text'],
  ['soft', '--accent-soft'],
  ['line', '--accent-line'],
  ['rgb', '--accent-rgb']
]

/** Applies a palette to the document, or (null) returns to the default Xbox green. */
export function applyAccent(p: AccentPalette | null): void {
  const root = document.documentElement.style
  for (const [k, v] of VARS) {
    if (p) root.setProperty(v, p[k])
    else root.removeProperty(v)
  }
}

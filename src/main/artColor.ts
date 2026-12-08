import { nativeImage, net } from 'electron'

/**
 * The most characteristic vivid colour of a piece of box art, tuned to read well on the app's dark
 * canvas. Pure (works on raw BGRA pixels) so it can be tested; null when the art is greyscale.
 */
export function dominantColor(bgra: Uint8Array, width: number, height: number): string | null {
  const bins = Array.from({ length: 24 }, () => ({ w: 0, r: 0, g: 0, b: 0 }))
  for (let i = 0; i < width * height; i++) {
    const b = bgra[i * 4] / 255
    const g = bgra[i * 4 + 1] / 255
    const r = bgra[i * 4 + 2] / 255
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const v = max
    const s = max === 0 ? 0 : (max - min) / max
    if (v < 0.18 || s < 0.22) continue // near-black and greys say nothing about the game
    let h = 0
    if (max === r) h = ((g - b) / (max - min) + 6) % 6
    else if (max === g) h = (b - r) / (max - min) + 2
    else h = (r - g) / (max - min) + 4
    const bin = bins[Math.min(23, Math.floor((h / 6) * 24))]
    const w = s * s * v // favour saturated, bright pixels
    bin.w += w
    bin.r += r * w
    bin.g += g * w
    bin.b += b * w
  }
  const best = bins.reduce((a, c) => (c.w > a.w ? c : a))
  if (best.w < width * height * 0.01) return null
  let r = best.r / best.w
  let g = best.g / best.w
  let b = best.b / best.w
  // Normalise into a readable accent: fairly saturated, bright enough for dark backgrounds.
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const targetV = Math.min(0.92, Math.max(0.72, max))
  const s = max === 0 ? 0 : Math.max(0.5, Math.min(0.85, (max - min) / max))
  const scale = (c: number) => {
    const rel = max === min ? 1 : (c - min) / (max - min)
    return Math.round((targetV * (1 - s) + targetV * s * rel) * 255)
  }
  ;[r, g, b] = [scale(r), scale(g), scale(b)]
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

const cache = new Map<string, string | null>()
const ALLOWED = /^https:\/\/(store-images\.s-microsoft\.com|images-eds-ssl\.xboxlive\.com)\//i
const STORE_IMAGES = /^https:\/\/store-images\.s-microsoft\.com\//i

/**
 * An Xbox or Store image as a data: URL (at most 4 MB), so the interface can draw it on a canvas
 * (images from other origins would make the canvas unreadable).
 */
export async function imageDataUrl(url: string, size?: number): Promise<string | null> {
  if (!ALLOWED.test(url)) return null
  const sized = size && STORE_IMAGES.test(url) ? `${url}${url.includes('?') ? '&' : '?'}w=${size}&h=${size}` : url
  const res = await net.fetch(sized)
  if (!res.ok) return null
  const type = res.headers.get('content-type') ?? ''
  if (!/^image\/(png|jpeg|webp|gif)/i.test(type)) return null
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length > 4 * 1024 * 1024) return null
  return `data:${type.split(';')[0]};base64,${buf.toString('base64')}`
}

/** Colour for a box-art URL (Xbox image hosts, or a data: URL), cached for the app's lifetime. */
export async function artColor(url: string): Promise<string | null> {
  if (cache.has(url)) return cache.get(url) ?? null
  let img: Electron.NativeImage
  if (url.startsWith('data:image/')) img = nativeImage.createFromDataURL(url)
  else if (ALLOWED.test(url)) {
    // Only the Store's image host takes size parameters; Xbox Live's rejects them (HTTP 400).
    const small = STORE_IMAGES.test(url) ? `${url}${url.includes('?') ? '&' : '?'}w=48&h=48` : url
    const res = await net.fetch(small)
    if (!res.ok) return null
    img = nativeImage.createFromBuffer(Buffer.from(await res.arrayBuffer()))
  } else return null
  if (img.isEmpty()) return null
  const sized = img.resize({ width: 32, height: 32, quality: 'good' })
  const color = dominantColor(sized.toBitmap(), 32, 32)
  if (cache.size > 300) cache.clear()
  cache.set(url, color)
  return color
}

import { describe, expect, it } from 'vitest'
import { learn, measureDetail, recommendSharpness } from '../src/renderer/src/lib/sharpness'

const W = 128
const H = 72
// A detailed scene: deterministic noise plus stripes.
function scene(): Uint8ClampedArray {
  const a = new Uint8ClampedArray(W * H * 4)
  let seed = 7
  for (let i = 0; i < W * H; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    const x = i % W
    const y = Math.floor(i / W)
    // Large shapes plus fine texture, like a game frame.
    const v = ((Math.floor(x / 11) + Math.floor(y / 9)) % 2 ? 160 : 80) + 25 * Math.sin(x * 1.3) * Math.sin(y * 1.1) + (seed % 8) - 4
    a.set([v, v, v, 255], i * 4)
  }
  return a
}
function blur(src: Uint8ClampedArray, r: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0
      let n = 0
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const xx = Math.min(W - 1, Math.max(0, x + dx))
          const yy = Math.min(H - 1, Math.max(0, y + dy))
          s += src[(yy * W + xx) * 4]
          n++
        }
      const v = s / n
      out.set([v, v, v, 255], (y * W + x) * 4)
    }
  return out
}
// Compression-like: each 8x8 block flattened to its average.
function blocks(src: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length)
  for (let by = 0; by < H; by += 8)
    for (let bx = 0; bx < W; bx += 8) {
      let s = 0
      let n = 0
      for (let y = by; y < Math.min(H, by + 8); y++) for (let x = bx; x < bx + 8; x++) (s += src[(y * W + x) * 4]), n++
      for (let y = by; y < Math.min(H, by + 8); y++) for (let x = bx; x < bx + 8; x++) {
        const v = s / n + ((x + y) % 2) // a little detail inside so the ratio is defined
        out.set([v, v, v, 255], (y * W + x) * 4)
      }
    }
  return out
}

describe('auto sharpness', () => {
  const crisp = measureDetail(scene(), W, H)
  const soft = measureDetail(blur(scene(), 1), W, H)
  const blocky = measureDetail(blocks(scene()), W, H)
  it('measures softness and compression blocks', () => {
    expect(soft.edge / soft.contrast).toBeLessThan(crisp.edge / crisp.contrast)
    expect(blocky.block).toBeGreaterThan(1.5)
    expect(crisp.block).toBeLessThan(1.3)
    const flat = measureDetail(new Uint8ClampedArray(W * H * 4).fill(20), W, H)
    expect(flat.contrast).toBe(0)
  })
  it('sharpens soft, upscaled pictures more and blocky ones less', () => {
    // Detail ratios in the calibrated range (see sharpness.ts).
    const d = (ratio: number, block = 1) => Array(6).fill({ edge: ratio * 40, contrast: 40, block })
    const native = recommendSharpness(d(0.3), 1080, 1080)!
    const upscaled = recommendSharpness(d(0.3), 720, 1200)!
    const softer = recommendSharpness(d(0.12), 720, 1200)!
    const blockier = recommendSharpness(d(0.12, 3), 720, 1200)!
    expect(upscaled).toBeGreaterThan(native)
    expect(softer).toBeGreaterThan(upscaled)
    expect(blockier).toBeLessThan(softer)
    for (const v of [native, upscaled, softer, blockier]) expect(v).toBeGreaterThanOrEqual(0.1), expect(v).toBeLessThanOrEqual(0.7)
  })
  it('waits for enough usable frames', () => {
    const dark = { edge: 1, contrast: 3, block: 1 }
    expect(recommendSharpness([crisp, crisp, dark, dark, dark, dark], 720, 1080)).toBeNull()
    expect(recommendSharpness(Array(6).fill(crisp), 0, 1080)).toBeNull()
  })
  it('learns per game, settling over sessions', () => {
    const a = learn(undefined, 0.4)
    expect(a).toEqual({ value: 0.4, sessions: 1 })
    const b = learn(a, 0.6)
    expect(b).toEqual({ value: 0.5, sessions: 2 })
    const late = learn({ value: 0.4, sessions: 9 }, 0.7)
    expect(late.value).toBeCloseTo(0.45, 5)
  })
})

it('gives sensible strengths for calibrated real-game numbers', async () => {
  const { recommendSharpness } = await import('../src/renderer/src/lib/sharpness')
  const at = (edge: number, contrast: number, block: number, src: number) => recommendSharpness(Array(6).fill({ edge, contrast, block }), src, 1200)
  // From Store screenshots: smooth art at 1080p, dense foliage at 1080p, compressed 720p.
  expect(at(10.3, 46.3, 0.81, 1080)).toBe(0.25)
  expect(at(9.31, 27.8, 1.04, 1080)).toBe(0.2)
  expect(at(6.84, 42.5, 4.1, 720)).toBe(0.3)
  // The same smooth game blurred by 2 px gets more.
  expect(at(0.078 * 44.5, 44.5, 1.0, 1080)).toBeGreaterThan(0.25)
})

/**
 * Auto sharpness: judges how much sharpening a stream needs from the frames themselves.
 *
 * Three things decide it:
 * - Upscaling: a 720p stream on a 1200-line display is stretched 1.67x and loses crispness; a
 *   1080p stream on a 1080p display is not stretched at all.
 * - Softness: low edge energy for the amount of contrast in the picture (low bitrate, motion blur,
 *   a soft art style) benefits from more sharpening.
 * - Blockiness: compression blocks (8x8 edges stronger than the detail inside them) get worse
 *   when sharpened, so they pull the strength down.
 */

export interface FrameDetail {
  /** RMS luma step to the right and down neighbours (0-255 scale). RMS, not mean: blurring a step
   * edge spreads it out without changing the mean step, but it does lower the RMS. */
  edge: number
  /** Standard deviation of luma: how much there is to see (dark or flat frames are skipped). */
  contrast: number
  /** Horizontal steps across 8-pixel block boundaries relative to steps inside blocks (1 = none). */
  block: number
}

/** Measures one RGBA crop. Crop it at an x offset that is a multiple of 8 so block edges line up. */
export function measureDetail(rgba: Uint8ClampedArray, w: number, h: number): FrameDetail {
  const y = new Float32Array(w * h)
  let sum = 0
  for (let i = 0, p = 0; i < y.length; i++, p += 4) {
    const v = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]
    y[i] = v
    sum += v
  }
  const mean = sum / y.length
  let varSum = 0
  for (let i = 0; i < y.length; i++) varSum += (y[i] - mean) ** 2
  let edge = 0
  let n = 0
  let boundary = 0
  let nb = 0
  let inner = 0
  let ni = 0
  for (let r = 0; r < h - 1; r++)
    for (let c = 0; c < w - 1; c++) {
      const i = r * w + c
      const sx = y[i + 1] - y[i]
      const sy = y[i + w] - y[i]
      const dx = Math.abs(sx)
      edge += sx * sx + sy * sy
      n++
      if (c % 8 === 7) {
        boundary += dx
        nb++
      } else {
        inner += dx
        ni++
      }
    }
  const innerMean = ni ? inner / ni : 0
  return {
    edge: n ? Math.sqrt(edge / n / 2) : 0,
    contrast: Math.sqrt(varSum / y.length),
    block: innerMean > 0.05 ? (nb ? boundary / nb : 0) / innerMean : 1
  }
}

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b)
  return s.length ? s[Math.floor(s.length / 2)] : 0
}
const lerp = (x: number, x0: number, x1: number, y0: number, y1: number) => (x <= x0 ? y0 : x >= x1 ? y1 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0))

/** Frames worth judging: enough contrast that they are not a dark loading screen or a flat menu. */
export const usable = (d: FrameDetail) => d.contrast >= 12

/** Recommended strength 0.1..0.7 (rounded to 5%), or null until there are enough usable frames. */
export function recommendSharpness(samples: FrameDetail[], sourceHeight: number, displayHeight: number, minFrames = 6): number | null {
  const ok = samples.filter(usable)
  if (ok.length < minFrames || sourceHeight <= 0) return null
  const scale = Math.max(1, displayHeight / sourceHeight)
  const base = Math.min(0.5, 0.2 + 0.2 * (scale - 1))
  const softness = median(ok.map((d) => d.edge / d.contrast))
  // Calibrated on 1080p game screenshots (Microsoft Store), clean, JPEG-compressed, downscaled to
  // 720p and blurred: edge/contrast ran 0.14 (smooth art) to 0.38 (dense detail) for clean frames
  // and fell 40-50% with a 1-2 px blur; clean frames scored up to 1.5 on the block measure and
  // heavily compressed ones 1.5 to 8.
  const soft = lerp(softness, 0.1, 0.35, 0.15, -0.05)
  const blocky = lerp(median(ok.map((d) => d.block)), 1.4, 2.4, 0, -0.15)
  const v = Math.min(0.7, Math.max(0.1, base + soft + blocky))
  return Math.round(v * 20) / 20
}

/** A game's learned strength after one more session (later sessions move it less, up to 1/5). */
export function learn(prev: { value: number; sessions: number } | undefined, next: number): { value: number; sessions: number } {
  if (!prev) return { value: next, sessions: 1 }
  const w = 1 / Math.min(5, prev.sessions + 1)
  return { value: Math.round((prev.value * (1 - w) + next * w) * 20) / 20, sessions: prev.sessions + 1 }
}

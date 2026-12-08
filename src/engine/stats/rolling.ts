/** Fixed-size rolling window with percentile queries. O(n log n) per query, n is small (<= 600). */
export class Rolling {
  private buf: number[] = []

  constructor(private size: number) {}

  push(v: number | null | undefined): void {
    if (v === null || v === undefined || !Number.isFinite(v)) return
    this.buf.push(v)
    if (this.buf.length > this.size) this.buf.shift()
  }

  get length(): number {
    return this.buf.length
  }

  values(): number[] {
    return this.buf.slice()
  }

  last(): number | null {
    return this.buf.length ? this.buf[this.buf.length - 1] : null
  }

  mean(): number | null {
    if (!this.buf.length) return null
    return this.buf.reduce((a, b) => a + b, 0) / this.buf.length
  }

  percentile(p: number): number | null {
    return percentile(this.buf, p)
  }

  stddev(): number | null {
    const m = this.mean()
    if (m === null) return null
    return Math.sqrt(this.buf.reduce((a, b) => a + (b - m) ** 2, 0) / this.buf.length)
  }

  clear(): void {
    this.buf = []
  }
}

/** Linear-interpolated percentile (p in [0, 100]). */
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null
  const s = [...values].sort((a, b) => a - b)
  const idx = (Math.min(100, Math.max(0, p)) / 100) * (s.length - 1)
  const lo = Math.floor(idx)
  const hi = Math.ceil(idx)
  return s[lo] + (s[hi] - s[lo]) * (idx - lo)
}

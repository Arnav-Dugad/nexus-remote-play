/**
 * "Record that": keeps the last 30–60 seconds of the stream ready to save.
 *
 * MediaRecorder output cannot be trimmed into a playable file (only the first chunk carries the
 * container header), so two recorders run staggered by half a period and each restarts every
 * period. Saving takes whichever has more history, which is always at least half a period.
 */
export interface RecorderLike {
  ondataavailable: ((e: { data: Blob }) => void) | null
  onstop: (() => void) | null
  readonly state: string
  start(timeslice?: number): void
  stop(): void
}

export interface ReplayDeps {
  stream: () => MediaStream | null
  createRecorder: (stream: MediaStream) => RecorderLike
  now?: () => number
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (t: unknown) => void
}

interface Slot {
  rec: RecorderLike
  chunks: Blob[]
  started: number
  timer: unknown
}

export class ReplayBuffer {
  private slots: (Slot | null)[] = [null, null]
  private staggerTimer: unknown = null
  private running = false
  private readonly now: () => number
  private readonly setTimer: (fn: () => void, ms: number) => unknown
  private readonly clearTimer: (t: unknown) => void

  constructor(
    private deps: ReplayDeps,
    readonly periodMs = 60_000
  ) {
    this.now = deps.now ?? (() => performance.now())
    this.setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
    this.clearTimer = deps.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>))
  }

  get active(): boolean {
    return this.running
  }

  /** Seconds that "Record that" would save right now. */
  available(): number {
    const oldest = this.oldest()
    return oldest ? Math.floor((this.now() - oldest.started) / 1000) : 0
  }

  start(): boolean {
    if (this.running) return true
    this.running = true
    if (!this.spawn(0)) {
      this.running = false
      return false
    }
    this.staggerTimer = this.setTimer(() => this.spawn(1), this.periodMs / 2)
    return true
  }

  /** Stops the recorder with the most history and returns its data; that slot starts again fresh. */
  async save(): Promise<{ blobs: Blob[]; seconds: number } | null> {
    const slot = this.oldest()
    if (!slot) return null
    const i = this.slots.indexOf(slot)
    const seconds = Math.round((this.now() - slot.started) / 1000)
    this.clearTimer(slot.timer)
    this.slots[i] = null
    await new Promise<void>((resolve) => {
      slot.rec.onstop = () => resolve()
      try {
        slot.rec.stop()
      } catch {
        resolve()
      }
    })
    if (this.running) this.spawn(i)
    return slot.chunks.length ? { blobs: slot.chunks, seconds } : null
  }

  stop(): void {
    this.running = false
    this.clearTimer(this.staggerTimer)
    for (let i = 0; i < this.slots.length; i++) this.discard(i)
  }

  private oldest(): Slot | null {
    const live = this.slots.filter((s): s is Slot => !!s && s.chunks.length > 0)
    return live.sort((a, b) => a.started - b.started)[0] ?? null
  }

  private spawn(i: number): boolean {
    if (!this.running) return false
    this.discard(i)
    const stream = this.deps.stream()
    if (!stream) return false
    let rec: RecorderLike
    try {
      rec = this.deps.createRecorder(stream)
    } catch {
      return false
    }
    const slot: Slot = { rec, chunks: [], started: this.now(), timer: null }
    rec.ondataavailable = (e) => {
      if (e.data.size) slot.chunks.push(e.data)
    }
    rec.start(1000)
    slot.timer = this.setTimer(() => this.spawn(i), this.periodMs)
    this.slots[i] = slot
    return true
  }

  private discard(i: number): void {
    const s = this.slots[i]
    if (!s) return
    this.clearTimer(s.timer)
    s.rec.ondataavailable = null
    s.rec.onstop = null
    try {
      if (s.rec.state !== 'inactive') s.rec.stop()
    } catch {
      /* already stopped */
    }
    this.slots[i] = null
  }
}

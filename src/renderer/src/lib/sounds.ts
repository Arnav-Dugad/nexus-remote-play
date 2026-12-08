/**
 * Soft interface sounds for controller navigation, synthesised with WebAudio (no audio files).
 * Kept quiet and short so they never compete with game audio; off while streaming.
 */
export type UiSound = 'move' | 'select' | 'back' | 'tab' | 'edge'

let ctx: AudioContext | null = null
let enabled = true
let last = 0

export function setUiSoundsEnabled(on: boolean): void {
  enabled = on
}

function audio(): AudioContext | null {
  if (!ctx) {
    try {
      ctx = new AudioContext({ latencyHint: 'interactive' })
    } catch {
      return null
    }
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function tone(a: AudioContext, at: number, freq: number, dur: number, gain: number, type: OscillatorType = 'sine', glideTo?: number): void {
  const osc = a.createOscillator()
  const g = a.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, at)
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, at + dur)
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(gain, at + 0.004)
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  osc.connect(g).connect(a.destination)
  osc.start(at)
  osc.stop(at + dur + 0.02)
}

export function playUiSound(kind: UiSound): void {
  if (!enabled) return
  const now = performance.now()
  // Held D-pad repeats quickly; thin the ticks out so it stays a soft patter, not a buzz.
  if (kind === 'move' && now - last < 55) return
  last = now
  const a = audio()
  if (!a) return
  const t = a.currentTime + 0.005
  switch (kind) {
    case 'move':
      tone(a, t, 2100, 0.035, 0.025, 'sine', 1900)
      break
    case 'tab':
      tone(a, t, 1500, 0.05, 0.03, 'sine', 1700)
      break
    case 'select':
      tone(a, t, 1250, 0.06, 0.04, 'triangle')
      tone(a, t + 0.045, 1870, 0.09, 0.035, 'triangle')
      break
    case 'back':
      tone(a, t, 1400, 0.07, 0.035, 'triangle', 900)
      break
    case 'edge':
      tone(a, t, 420, 0.06, 0.03, 'sine', 360)
      break
  }
}

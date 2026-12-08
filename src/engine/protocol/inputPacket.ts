/**
 * Binary codec for the Xbox streaming "input" data channel (protocol 1.0).
 * Layout as documented by the MIT-licensed Greenlight / xbox-xcloud-player projects:
 *
 *   u16 reportType (bit flags) | u32 sequence | f64 timestamp(ms) | sections...
 *
 * Sections are written in flag order: Metadata(1), Gamepad(2) ... ClientMetadata(8) is sent alone.
 * All multi-byte values are little-endian.
 */

export const ReportType = {
  None: 0,
  Metadata: 1,
  Gamepad: 2,
  Pointer: 4,
  ClientMetadata: 8,
  ServerMetadata: 16,
  Mouse: 32,
  Keyboard: 64,
  Vibration: 128,
  Sensor: 256
} as const

export const ButtonBit = {
  Nexus: 2,
  Menu: 4,
  View: 8,
  A: 16,
  B: 32,
  X: 64,
  Y: 128,
  DPadUp: 256,
  DPadDown: 512,
  DPadLeft: 1024,
  DPadRight: 2048,
  LeftShoulder: 4096,
  RightShoulder: 8192,
  LeftThumb: 16384,
  RightThumb: 32768
} as const

export type XboxButton = keyof typeof ButtonBit

/** Normalized controller state. Axes in [-1, 1] with +Y meaning "up"; triggers in [0, 1]. */
export interface GamepadState {
  index: number
  buttons: number // ButtonBit mask
  lx: number
  ly: number
  rx: number
  ry: number
  lt: number
  rt: number
}

export interface FrameMetadata {
  serverDataKey: number
  firstFramePacketArrivalTimeMs: number
  frameSubmittedTimeMs: number
  frameDecodedTimeMs: number
  frameRenderedTimeMs: number
}

export const HEADER_SIZE = 14
export const GAMEPAD_FRAME_SIZE = 23
export const METADATA_FRAME_SIZE = 28

export const neutralGamepad = (index: number): GamepadState => ({ index, buttons: 0, lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0 })

export function axisToInt16(v: number): number {
  if (!Number.isFinite(v)) return 0
  const s = Math.round(v * 32767)
  return s > 32767 ? 32767 : s < -32767 ? -32767 : s
}

export function triggerToUint16(v: number): number {
  if (!(v > 0)) return 0
  if (v >= 1) return 65535
  return Math.round(v * 65535)
}

/** Packets are clamped to u32 because the console expects 32-bit millisecond values. */
const u32 = (v: number) => (Number.isFinite(v) && v > 0 ? Math.floor(v) >>> 0 : 0)

function writeHeader(view: DataView, reportType: number, sequence: number, timestampMs: number): void {
  view.setUint16(0, reportType, true)
  view.setUint32(2, sequence >>> 0, true)
  view.setFloat64(6, timestampMs, true)
}

export function encodeClientMetadata(sequence: number, maxTouchPoints: number, timestampMs: number): ArrayBuffer {
  const buf = new ArrayBuffer(HEADER_SIZE + 1)
  const v = new DataView(buf)
  writeHeader(v, ReportType.ClientMetadata, sequence, timestampMs)
  v.setUint8(HEADER_SIZE, Math.max(0, Math.min(255, maxTouchPoints)))
  return buf
}

export function encodeInputReport(sequence: number, timestampMs: number, gamepads: GamepadState[], metadata: FrameMetadata[] = [], nowMs = timestampMs): ArrayBuffer {
  let type = 0
  let size = HEADER_SIZE
  const meta = metadata.slice(0, 255)
  const pads = gamepads.slice(0, 4)
  if (meta.length) {
    type |= ReportType.Metadata
    size += 1 + METADATA_FRAME_SIZE * meta.length
  }
  if (pads.length) {
    type |= ReportType.Gamepad
    size += 1 + GAMEPAD_FRAME_SIZE * pads.length
  }
  const buf = new ArrayBuffer(size)
  const v = new DataView(buf)
  writeHeader(v, type, sequence, timestampMs)
  let o = HEADER_SIZE
  if (meta.length) {
    v.setUint8(o++, meta.length)
    for (const f of meta) {
      v.setUint32(o, u32(f.serverDataKey), true)
      v.setUint32(o + 4, u32(f.firstFramePacketArrivalTimeMs), true)
      v.setUint32(o + 8, u32(f.frameSubmittedTimeMs), true)
      v.setUint32(o + 12, u32(f.frameDecodedTimeMs), true)
      v.setUint32(o + 16, u32(f.frameRenderedTimeMs), true)
      v.setUint32(o + 20, u32(nowMs), true) // framePacketTime
      v.setUint32(o + 24, u32(nowMs), true) // frameDateNow
      o += METADATA_FRAME_SIZE
    }
  }
  if (pads.length) {
    v.setUint8(o++, pads.length)
    for (const p of pads) {
      v.setUint8(o, p.index)
      v.setUint16(o + 1, p.buttons & 0xffff, true)
      v.setInt16(o + 3, axisToInt16(p.lx), true)
      v.setInt16(o + 5, axisToInt16(p.ly), true)
      v.setInt16(o + 7, axisToInt16(p.rx), true)
      v.setInt16(o + 9, axisToInt16(p.ry), true)
      v.setUint16(o + 11, triggerToUint16(p.lt), true)
      v.setUint16(o + 13, triggerToUint16(p.rt), true)
      v.setUint32(o + 15, 1, true) // physical physicality
      v.setUint32(o + 19, 1, true) // virtual physicality
      o += GAMEPAD_FRAME_SIZE
    }
  }
  return buf
}

/** Decodes the gamepad section of a packet produced by encodeInputReport (used by tests and the input tester). */
export function decodeInputReport(buf: ArrayBuffer): { type: number; sequence: number; timestamp: number; gamepads: GamepadState[]; metadataCount: number } {
  const v = new DataView(buf)
  const type = v.getUint16(0, true)
  const sequence = v.getUint32(2, true)
  const timestamp = v.getFloat64(6, true)
  let o = HEADER_SIZE
  let metadataCount = 0
  if (type & ReportType.Metadata) {
    metadataCount = v.getUint8(o++)
    o += metadataCount * METADATA_FRAME_SIZE
  }
  const gamepads: GamepadState[] = []
  if (type & ReportType.Gamepad) {
    const n = v.getUint8(o++)
    for (let i = 0; i < n; i++) {
      gamepads.push({
        index: v.getUint8(o),
        buttons: v.getUint16(o + 1, true),
        lx: v.getInt16(o + 3, true) / 32767,
        ly: v.getInt16(o + 5, true) / 32767,
        rx: v.getInt16(o + 7, true) / 32767,
        ry: v.getInt16(o + 9, true) / 32767,
        lt: v.getUint16(o + 11, true) / 65535,
        rt: v.getUint16(o + 13, true) / 65535
      })
      o += GAMEPAD_FRAME_SIZE
    }
  }
  return { type, sequence, timestamp, gamepads, metadataCount }
}

export interface VibrationReport {
  gamepadIndex: number
  leftMotor: number
  rightMotor: number
  leftTrigger: number
  rightTrigger: number
  durationMs: number
  delayMs: number
  repeat: number
}

export type ServerInputMessage =
  | { kind: 'vibration'; report: VibrationReport }
  | { kind: 'server-metadata'; width: number; height: number }
  | { kind: 'unknown'; type: number }

/** Decodes packets the console sends on the input channel. */
export function decodeServerInput(buf: ArrayBuffer): ServerInputMessage {
  const v = new DataView(buf)
  if (v.byteLength < 2) return { kind: 'unknown', type: -1 }
  const type = v.getUint8(0)
  if (type === ReportType.Vibration && v.byteLength >= 13) {
    const pct = (x: number) => Math.min(100, x) / 100
    return {
      kind: 'vibration',
      report: {
        gamepadIndex: v.getUint8(3),
        leftMotor: pct(v.getUint8(4)),
        rightMotor: pct(v.getUint8(5)),
        leftTrigger: pct(v.getUint8(6)),
        rightTrigger: pct(v.getUint8(7)),
        durationMs: v.getUint16(8, true),
        delayMs: v.getUint16(10, true),
        repeat: v.getUint8(12)
      }
    }
  }
  if (type === ReportType.ServerMetadata && v.byteLength >= 10) {
    return { kind: 'server-metadata', height: v.getUint32(2, true), width: v.getUint32(6, true) }
  }
  return { kind: 'unknown', type }
}

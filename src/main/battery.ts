import { logger } from './log'

const log = logger('battery')

import type { PadBattery } from '../shared/types'
export type { PadBattery }

type BatteryFn = (slot: number, devType: number, out: { BatteryType?: number; BatteryLevel?: number }) => number
let fn: BatteryFn | null | undefined

/** Loads XInput lazily; null (feature off) when the library or DLL is unavailable. */
function xinput(): BatteryFn | null {
  if (fn !== undefined) return fn
  fn = null
  if (process.platform !== 'win32') return fn
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi') as typeof import('koffi')
    const lib = koffi.load('xinput1_4.dll')
    koffi.struct('XINPUT_BATTERY_INFORMATION', { BatteryType: 'uint8', BatteryLevel: 'uint8' })
    fn = lib.func('uint32 __stdcall XInputGetBatteryInformation(uint32 idx, uint8 dev, _Out_ XINPUT_BATTERY_INFORMATION *info)') as BatteryFn
  } catch (e) {
    log.warn(`Controller battery unavailable: ${(e as Error).message}`)
  }
  return fn
}

/** Turns XInput battery reports into display values. Exported for tests. */
export function toPadBattery(slot: number, result: number, info: { BatteryType?: number; BatteryLevel?: number }): PadBattery | null {
  if (result !== 0) return null // ERROR_DEVICE_NOT_CONNECTED and friends
  const type = info.BatteryType ?? 0
  if (type === 0) return null // BATTERY_TYPE_DISCONNECTED
  const wired = type === 1
  const lvl = info.BatteryLevel ?? 0
  return { slot, wired, level: wired || type === 0xff ? null : (Math.min(3, Math.max(0, lvl)) as PadBattery['level']) }
}

export function readBatteries(): PadBattery[] {
  const f = xinput()
  if (!f) return []
  const out: PadBattery[] = []
  for (let slot = 0; slot < 4; slot++) {
    const info: { BatteryType?: number; BatteryLevel?: number } = {}
    try {
      const b = toPadBattery(slot, f(slot, 0, info), info)
      if (b) out.push(b)
    } catch {
      /* one bad slot should not hide the others */
    }
  }
  return out
}

/** Polls every 15 s and reports only when something changed. */
export function watchBatteries(onChange: (list: PadBattery[]) => void): () => void {
  let last = ''
  const tick = () => {
    const list = readBatteries()
    const key = JSON.stringify(list)
    if (key !== last) {
      last = key
      onChange(list)
    }
  }
  tick()
  const t = setInterval(tick, 15_000)
  return () => clearInterval(t)
}

import { app } from 'electron'
import os from 'node:os'
import type { NetModeStatus } from '../shared/types'
import { logger } from './log'

const log = logger('netmode')

/**
 * Game Network Mode: while a stream runs, (1) Wi-Fi goes into Windows' media streaming mode with
 * background scanning paused (the same thing Moonlight does; Windows undoes both as soon as our
 * WLAN handle closes), (2) Windows' power mode is set to Best performance and restored afterwards,
 * (3) the app's GPU and renderer processes run at above-normal priority.
 */
type Koffi = typeof import('koffi')
let k: Koffi | null | undefined
const koffi = (): Koffi | null => {
  if (k !== undefined) return k
  k = null
  if (process.platform !== 'win32') return k
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    k = require('koffi') as Koffi
  } catch (e) {
    log.warn(`Game network mode unavailable: ${(e as Error).message}`)
  }
  return k
}

interface Wlan {
  open: (ver: number, res: null, neg: number[], h: unknown[]) => number
  enumIf: (h: unknown, res: null, list: unknown[]) => number
  setIf: (h: unknown, guid: Buffer, op: number, size: number, data: Buffer, res: null) => number
  free: (p: unknown) => void
  close: (h: unknown, res: null) => number
}
interface Power {
  getEffective: (g: Record<string, unknown>) => number
  setActive: (g: Record<string, unknown>) => number
}
let wlanFns: Wlan | null | undefined
let powerFns: Power | null | undefined

function wlan(): Wlan | null {
  if (wlanFns !== undefined) return wlanFns
  wlanFns = null
  const kf = koffi()
  if (!kf) return null
  try {
    const lib = kf.load('wlanapi.dll')
    kf.pointer('WLAN_HANDLE', kf.opaque())
    wlanFns = {
      open: lib.func('uint32 __stdcall WlanOpenHandle(uint32 ver, void *res, _Out_ uint32 *neg, _Out_ WLAN_HANDLE *h)') as Wlan['open'],
      enumIf: lib.func('uint32 __stdcall WlanEnumInterfaces(WLAN_HANDLE h, void *res, _Out_ void **list)') as Wlan['enumIf'],
      setIf: lib.func('uint32 __stdcall WlanSetInterface(WLAN_HANDLE h, void *guid, int op, uint32 size, void *data, void *res)') as Wlan['setIf'],
      free: lib.func('void __stdcall WlanFreeMemory(void *p)') as Wlan['free'],
      close: lib.func('uint32 __stdcall WlanCloseHandle(WLAN_HANDLE h, void *res)') as Wlan['close']
    }
  } catch (e) {
    log.warn(`WLAN API unavailable: ${(e as Error).message}`)
  }
  return wlanFns
}

const BEST = { d1: 0xded574b5, d2: 0x45a0, d3: 0x4f42, d4: [0x87, 0x37, 0x46, 0x34, 0x5c, 0x09, 0xc2, 0x38] }
function power(): Power | null {
  if (powerFns !== undefined) return powerFns
  powerFns = null
  const kf = koffi()
  if (!kf) return null
  try {
    const lib = kf.load('powrprof.dll')
    kf.struct('NX_GUID', { d1: 'uint32', d2: 'uint16', d3: 'uint16', d4: kf.array('uint8', 8) })
    powerFns = {
      getEffective: lib.func('uint32 __stdcall PowerGetEffectiveOverlayScheme(_Out_ NX_GUID *g)') as Power['getEffective'],
      setActive: lib.func('uint32 __stdcall PowerSetActiveOverlayScheme(NX_GUID g)') as Power['setActive']
    }
  } catch (e) {
    log.warn(`Power mode API unavailable: ${(e as Error).message}`)
  }
  return powerFns
}

const sameGuid = (a: Record<string, unknown>, b: typeof BEST) => a.d1 === b.d1 && a.d2 === b.d2 && a.d3 === b.d3 && JSON.stringify(Array.from(a.d4 as number[])) === JSON.stringify(b.d4)

let active: { handle: unknown | null; previousPower: Record<string, unknown> | null; pids: number[] } | null = null

/** Turns Game Network Mode on for the duration of a stream; safe to call more than once. */
export function beginNetMode(): NetModeStatus {
  if (active) return status
  const s: NetModeStatus = { wifi: 'unavailable', power: 'unavailable', priority: false }
  active = { handle: null, previousPower: null, pids: [] }
  // 1. Wi-Fi: media streaming mode on, background scanning off (reverts when the handle closes).
  const w = wlan()
  if (w) {
    try {
      const neg = [0]
      const h: unknown[] = [null]
      if (w.open(2, null, neg, h) === 0) {
        const lp: unknown[] = [null]
        if (w.enumIf(h[0], null, lp) === 0) {
          const kf = koffi()!
          const n = kf.decode(lp[0], 'uint32') as number
          let done = 0
          for (let i = 0; i < n; i++) {
            const guid = Buffer.from(kf.decode(lp[0], 8 + i * 532, kf.array('uint8', 16)) as number[])
            const off = Buffer.alloc(4)
            const on = Buffer.alloc(4)
            on.writeUInt32LE(1)
            const a = w.setIf(h[0], guid, 2, 4, off, null) // wlan_intf_opcode_background_scan_enabled = FALSE
            const b = w.setIf(h[0], guid, 3, 4, on, null) // wlan_intf_opcode_media_streaming_mode = TRUE
            if (a === 0 || b === 0) done++
          }
          w.free(lp[0])
          s.wifi = n === 0 ? 'not-wifi' : done ? 'optimized' : 'unavailable'
        }
        active.handle = h[0]
      }
    } catch (e) {
      log.warn(`Wi-Fi optimisation failed: ${(e as Error).message}`)
    }
  }
  // 2. Power mode: Best performance while streaming.
  const p = power()
  if (p) {
    try {
      const cur: Record<string, unknown> = {}
      if (p.getEffective(cur) === 0) {
        if (sameGuid(cur, BEST)) s.power = 'already'
        else if (p.setActive(BEST) === 0) {
          active.previousPower = cur
          s.power = 'best'
        }
      }
    } catch (e) {
      log.warn(`Power mode change failed: ${(e as Error).message}`)
    }
  }
  // 3. Priority for the processes that receive, decode and draw the stream.
  try {
    for (const m of app.getAppMetrics()) {
      if (m.type === 'GPU' || m.type === 'Tab') {
        os.setPriority(m.pid, os.constants.priority.PRIORITY_ABOVE_NORMAL)
        active.pids.push(m.pid)
      }
    }
    s.priority = active.pids.length > 0
  } catch {
    /* priority is a bonus */
  }
  status = s
  log.info(`Game network mode on (Wi-Fi ${s.wifi}, power ${s.power}, priority ${s.priority})`)
  return s
}

let status: NetModeStatus = { wifi: 'unavailable', power: 'unavailable', priority: false }

/** Restores everything Game Network Mode changed. */
export function endNetMode(): void {
  const a = active
  if (!a) return
  active = null
  try {
    if (a.handle) wlan()?.close(a.handle, null)
  } catch {
    /* closing also happens when the process exits */
  }
  try {
    if (a.previousPower) power()?.setActive(a.previousPower)
  } catch (e) {
    log.warn(`Could not restore the power mode: ${(e as Error).message}`)
  }
  for (const pid of a.pids) {
    try {
      os.setPriority(pid, os.constants.priority.PRIORITY_NORMAL)
    } catch {
      /* process gone */
    }
  }
  log.info('Game network mode off; settings restored')
}

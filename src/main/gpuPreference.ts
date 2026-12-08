import { app } from 'electron'
import { execFile } from 'node:child_process'
import type { GpuPreference } from '../shared/types'
import { logger } from './log'

const log = logger('gpu')

/**
 * On Windows laptops with two GPUs, Windows (not Chromium) decides which GPU an app runs on, using
 * the per-app choice in Settings › System › Display › Graphics. That choice lives in this per-user
 * registry key, keyed by the executable path; we write it for our own executable so the in-app
 * "GPU preference" actually takes effect (on the next launch).
 */
const KEY = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences'

let restartNeeded = false
export const gpuRestartNeeded = (): boolean => restartNeeded

function reg(args: string[]): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    execFile('reg', args, { windowsHide: true, timeout: 5000 }, (err, stdout) => resolve({ ok: !err, out: String(stdout ?? '') }))
  })
}

/** The registry value for a preference, or null to leave the choice to Windows. */
export function registryValue(pref: GpuPreference): string | null {
  if (pref === 'high-performance') return 'GpuPreference=2;'
  if (pref === 'low-power') return 'GpuPreference=1;'
  return null
}

export async function applyWindowsGpuPreference(pref: GpuPreference): Promise<void> {
  // Only for installed builds: development runs use electron.exe, and the portable build runs from a
  // temporary folder whose path changes every launch (it would litter the registry).
  if (process.platform !== 'win32' || !app.isPackaged || process.env.PORTABLE_EXECUTABLE_DIR) return
  const exe = process.execPath
  const want = registryValue(pref)
  const current = await reg(['query', KEY, '/v', exe])
  const have = /REG_SZ\s+(.+)$/m.exec(current.out)?.[1]?.trim() ?? null
  if (want === null) {
    // "Let Windows decide": remove only a value this app would have written.
    if (have && /^GpuPreference=[12];$/.test(have)) {
      const r = await reg(['delete', KEY, '/v', exe, '/f'])
      if (r.ok) restartNeeded = true
    }
    return
  }
  if (have === want) return
  const r = await reg(['add', KEY, '/v', exe, '/t', 'REG_SZ', '/d', want, '/f'])
  if (r.ok) {
    restartNeeded = true
    log.info(`Windows GPU preference set to ${pref}; applies after restart`)
  } else log.warn('Could not set the Windows GPU preference')
}

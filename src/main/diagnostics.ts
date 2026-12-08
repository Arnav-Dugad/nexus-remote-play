import { app, screen } from 'electron'
import { execFile } from 'node:child_process'
import dns from 'node:dns/promises'
import net from 'node:net'
import os from 'node:os'
import type { GpuPreference, HardwareInfo, NetworkProbeResult } from '../shared/types'
import { gpuRestartNeeded } from './gpuPreference'
import { logger } from './log'

const log = logger('diag')

function run(cmd: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 1024 * 1024 }, (err, stdout) => {
      resolve(err && !stdout ? '' : String(stdout))
    })
  })
}

/** Parses `netsh wlan show interfaces` output (English and most localized key layouts use "Key : Value"). */
export function parseNetshWlan(out: string): NetworkProbeResult['wifi'] & { connected: boolean } {
  const kv = new Map<string, string>()
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^\s*([^:]+?)\s*:\s*(.+?)\s*$/)
    if (m && !kv.has(m[1].toLowerCase())) kv.set(m[1].toLowerCase(), m[2])
  }
  const state = kv.get('state') ?? ''
  const num = (k: string) => {
    const v = kv.get(k)
    return v ? parseFloat(v.replace(',', '.')) : undefined
  }
  return {
    connected: /^connected/i.test(state),
    ssid: kv.get('ssid'),
    signalPct: num('signal'),
    radioType: kv.get('radio type'),
    band: kv.get('band'),
    channel: kv.get('channel'),
    receiveRateMbps: num('receive rate (mbps)'),
    transmitRateMbps: num('transmit rate (mbps)')
  }
}

function tcpConnectTime(host: string, port: number, family: 4 | 6 | 0 = 0, timeoutMs = 3000): Promise<number> {
  return new Promise((resolve, reject) => {
    const start = process.hrtime.bigint()
    const sock = net.connect({ host, port, family: family || undefined, timeout: timeoutMs })
    sock.once('connect', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6
      sock.destroy()
      resolve(ms)
    })
    sock.once('timeout', () => {
      sock.destroy()
      reject(new Error('timeout'))
    })
    sock.once('error', (e) => {
      sock.destroy()
      reject(e)
    })
  })
}

const median = (a: number[]) => {
  if (!a.length) return null
  const s = [...a].sort((x, y) => x - y)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export async function probeNetwork(regionHost: string | undefined, trace: boolean): Promise<NetworkProbeResult> {
  const errors: string[] = []
  const interfaces: NetworkProbeResult['interfaces'] = []
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.internal) continue
      interfaces.push({ name, family: a.family === 'IPv6' ? 'IPv6' : 'IPv4', address: a.address, internal: a.internal })
    }
  }

  let connectionType: NetworkProbeResult['connectionType'] = 'unknown'
  let wifi: NetworkProbeResult['wifi']
  if (process.platform === 'win32') {
    const out = await run('netsh', ['wlan', 'show', 'interfaces'], 5000)
    const parsed = parseNetshWlan(out)
    if (parsed.connected) {
      connectionType = 'wifi'
      const { connected: _c, ...rest } = parsed
      wifi = rest
    } else if (interfaces.some((i) => /ethernet|realtek|intel.*connection|lan/i.test(i.name))) {
      connectionType = 'ethernet'
    }
  }

  const samples: number[] = []
  let ipv6Reachable: boolean | null = null
  let route: string[] | undefined
  if (regionHost) {
    for (let i = 0; i < 10; i++) {
      try {
        samples.push(await tcpConnectTime(regionHost, 443))
      } catch (e) {
        errors.push(`TCP probe ${i + 1} failed: ${(e as Error).message}`)
      }
      await new Promise((r) => setTimeout(r, 150))
    }
    try {
      const v6 = await dns.lookup(regionHost, { family: 6 })
      await tcpConnectTime(v6.address, 443, 6)
      ipv6Reachable = true
    } catch {
      ipv6Reachable = false
    }
    if (trace && process.platform === 'win32') {
      const out = await run('tracert', ['-d', '-h', '24', '-w', '700', regionHost], 90000)
      route = out
        .split(/\r?\n/)
        .filter((l) => /^\s*\d+\s/.test(l))
        .map((l) => l.trim().replace(/\s+/g, ' '))
    }
  } else {
    errors.push('Sign in to measure latency to your Xbox streaming region.')
  }

  const diffs = samples.slice(1).map((v, i) => Math.abs(v - samples[i]))
  return {
    interfaces,
    connectionType,
    wifi,
    regionHost,
    tcpRttSamplesMs: samples.map((s) => Math.round(s * 10) / 10),
    tcpRttMedianMs: median(samples),
    tcpRttJitterMs: diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : null,
    ipv6Reachable,
    route,
    errors
  }
}

const VENDORS: Record<number, string> = { 0x10de: 'NVIDIA', 0x1002: 'AMD', 0x8086: 'Intel', 0x1414: 'Microsoft' }

export async function hardwareInfo(gpuPreference: GpuPreference): Promise<HardwareInfo> {
  const gpus: HardwareInfo['gpus'] = []
  try {
    const info = (await app.getGPUInfo('complete')) as {
      gpuDevice?: { vendorId: number; deviceId: number; active: boolean; driverVersion?: string; deviceString?: string }[]
    }
    for (const g of info.gpuDevice ?? []) {
      if (g.vendorId === 0x1414) continue // Microsoft Basic Render Driver
      gpus.push({
        vendor: VENDORS[g.vendorId] ?? `0x${g.vendorId.toString(16)}`,
        device: g.deviceString || `Device 0x${g.deviceId.toString(16)}`,
        driver: g.driverVersion,
        active: !!g.active
      })
    }
  } catch (e) {
    log.warn('GPU info unavailable', e)
  }
  if (process.platform === 'win32' && gpus.some((g) => g.device.startsWith('Device 0x'))) {
    // Fill in marketing names when Chromium only reports PCI IDs.
    const out = await run('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name }'], 8000)
    const names = out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
    for (const g of gpus) {
      const match = names.find((n) => n.toLowerCase().includes(g.vendor.toLowerCase()))
      if (g.device.startsWith('Device 0x') && match) g.device = match
    }
  }
  const status = app.getGPUFeatureStatus() as unknown as Record<string, string>
  const hw = status.video_decode?.startsWith('enabled') ?? null
  return {
    gpus,
    hardwareDecodeH264: hw,
    hardwareDecodeHevc: null, // determined in the renderer via MediaCapabilities
    displays: screen.getAllDisplays().map((d) => ({
      width: Math.round(d.size.width * d.scaleFactor),
      height: Math.round(d.size.height * d.scaleFactor),
      scaleFactor: d.scaleFactor,
      refreshHz: Math.round(d.displayFrequency ?? 60),
      primary: d.id === screen.getPrimaryDisplay().id
    })),
    cpuModel: os.cpus()[0]?.model?.trim() ?? 'Unknown CPU',
    cpuCores: os.cpus().length,
    memoryGb: Math.round(os.totalmem() / 1024 ** 3),
    gpuPreference,
    gpuRestartNeeded: gpuRestartNeeded()
  }
}

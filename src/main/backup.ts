import fs from 'node:fs'
import path from 'node:path'
import { sanitizeSettings } from '../shared/settings'
import type { BackupSummary, SessionRecord, Settings } from '../shared/types'

/**
 * Whole-setup export and import, to move to another PC. The file holds settings (profiles, keys,
 * per-game and per-network setups) and optionally console/brand images and play history. Sign-in
 * tokens are never included; device-specific choices (GPU, audio devices, overlay position) stay as
 * they are on the importing PC.
 */
export const BACKUP_FORMAT = 'arnav-xbox-streaming-setup'
export const BRAND_FILE = /^(console-series-x|console-series-s|console-xbox-one|controller|logo-platform|logo-account|hero-background|hero-series-x|hero-series-s|tile-controls|tile-quality|tile-network|tile-consoles|xbox-button)\.(svg|png|webp|jpg)$/

export interface BackupFile {
  format: typeof BACKUP_FORMAT
  formatVersion: 1
  appVersion: string
  exportedAt: string
  settings: Settings
  images?: { name: string; base64: string }[]
  history?: SessionRecord[]
}


const MAX_IMAGE = 8 * 1024 * 1024

export function buildBackup(settings: Settings, opts: { images: boolean; history: boolean }, src: { appVersion: string; brandDir: string; history: SessionRecord[] }): BackupFile {
  const file: BackupFile = { format: BACKUP_FORMAT, formatVersion: 1, appVersion: src.appVersion, exportedAt: new Date().toISOString(), settings }
  if (opts.images) {
    file.images = []
    try {
      for (const name of fs.readdirSync(src.brandDir)) {
        if (!BRAND_FILE.test(name)) continue
        const data = fs.readFileSync(path.join(src.brandDir, name))
        if (data.length <= MAX_IMAGE) file.images.push({ name, base64: data.toString('base64') })
      }
    } catch {
      /* no brand folder: nothing to include */
    }
  }
  if (opts.history) file.history = src.history
  return file
}

/** True when the bytes really are the image type the name says (an SVG must not carry script). */
export function validImage(name: string, data: Buffer): boolean {
  if (data.length === 0 || data.length > MAX_IMAGE) return false
  const ext = name.split('.').pop()
  if (ext === 'png') return data.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  if (ext === 'jpg') return data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff
  if (ext === 'webp') return data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP'
  if (ext === 'svg') {
    const text = data.toString('utf8')
    return /<svg[\s>]/i.test(text) && !/<script|javascript:|\son\w+\s*=/i.test(text)
  }
  return false
}

const isRecord = (r: unknown): r is SessionRecord =>
  !!r && typeof r === 'object' && typeof (r as SessionRecord).id === 'string' && typeof (r as SessionRecord).startedAt === 'number' && typeof (r as SessionRecord).endedAt === 'number' && !!(r as SessionRecord).summary && typeof (r as SessionRecord).summary === 'object'

/** Parses and validates a backup file; throws a readable error when it is not one. */
export function parseBackup(text: string): BackupFile {
  let raw: Partial<BackupFile>
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('This file is not an Arnav Xbox Streaming setup file.')
  }
  if (!raw || raw.format !== BACKUP_FORMAT) throw new Error('This file is not an Arnav Xbox Streaming setup file.')
  if (raw.formatVersion !== 1) throw new Error('This setup file was made by a newer version. Update the app and try again.')
  return {
    format: BACKUP_FORMAT,
    formatVersion: 1,
    appVersion: typeof raw.appVersion === 'string' ? raw.appVersion.slice(0, 20) : '?',
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt.slice(0, 40) : '',
    settings: sanitizeSettings(raw.settings),
    images: Array.isArray(raw.images)
      ? raw.images
          .filter((i) => i && typeof i.name === 'string' && BRAND_FILE.test(i.name) && typeof i.base64 === 'string')
          .slice(0, 20)
          .filter((i) => validImage(i.name, Buffer.from(i.base64, 'base64')))
      : undefined,
    history: Array.isArray(raw.history) ? raw.history.filter(isRecord).slice(-100) : undefined
  }
}

export function summarize(b: BackupFile): BackupSummary {
  return {
    appVersion: b.appVersion,
    exportedAt: b.exportedAt,
    profiles: b.settings.customProfiles.length,
    games: Object.keys(b.settings.perGame).length,
    networks: Object.keys(b.settings.networkProfiles).length,
    images: b.images?.length ?? 0,
    sessions: b.history?.length ?? 0
  }
}

/**
 * Imported settings with this PC's device-specific choices kept: GPU preference, audio devices,
 * overlay position, the update note already seen and onboarding state. Custom profiles are merged
 * by id (the imported version wins), so profiles made on this PC are not lost.
 */
export function mergeImportedSettings(current: Settings, imported: Settings): Settings {
  const profiles = new Map(current.customProfiles.map((p) => [p.id, p]))
  for (const p of imported.customProfiles) profiles.set(p.id, p)
  return sanitizeSettings({
    ...imported,
    customProfiles: [...profiles.values()],
    gpuPreference: current.gpuPreference,
    lastSeenVersion: current.lastSeenVersion,
    onboardingComplete: current.onboardingComplete || imported.onboardingComplete,
    audio: { ...imported.audio, outputDeviceId: current.audio.outputDeviceId, inputDeviceId: current.audio.inputDeviceId },
    display: { ...imported.display, overlayPosition: current.display.overlayPosition }
  })
}

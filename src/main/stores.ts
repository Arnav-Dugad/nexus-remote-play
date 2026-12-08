import { app, safeStorage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { sanitizeSettings } from '../shared/settings'
import type { SessionRecord, Settings } from '../shared/types'
import { logger } from './log'

const log = logger('store')

const file = (name: string) => path.join(app.getPath('userData'), name)

/** Atomic write: write to a temp file then rename, so a crash never leaves a half-written file. */
function writeAtomic(p: string, data: string | Buffer): void {
  fs.mkdirSync(path.dirname(p), { recursive: true })
  const tmp = `${p}.${process.pid}.tmp`
  fs.writeFileSync(tmp, data)
  fs.renameSync(tmp, p)
}

// ---------------------------------------------------------------------------------------------
// Secure credential store. Uses Electron safeStorage which, on Windows, is backed by DPAPI and
// bound to the current Windows user. If DPAPI is unavailable NEXUS refuses to persist tokens
// (the user simply has to sign in again next launch) rather than storing them in plain text.
// ---------------------------------------------------------------------------------------------
export class SecureStore {
  private path = file('credentials.bin')

  available(): boolean {
    return safeStorage.isEncryptionAvailable()
  }

  load<T>(): T | null {
    try {
      if (!fs.existsSync(this.path)) return null
      if (!this.available()) {
        log.warn('OS encryption unavailable; stored credentials cannot be read')
        return null
      }
      const plain = safeStorage.decryptString(fs.readFileSync(this.path))
      return JSON.parse(plain) as T
    } catch (e) {
      log.error('Failed to read credential store, discarding it', e)
      this.clear()
      return null
    }
  }

  save(data: unknown): void {
    if (!this.available()) {
      log.warn('OS encryption unavailable; credentials will not be persisted')
      return
    }
    writeAtomic(this.path, safeStorage.encryptString(JSON.stringify(data)))
  }

  clear(): void {
    try {
      fs.rmSync(this.path, { force: true })
    } catch {
      /* ignore */
    }
  }
}

export class SettingsStore {
  private path = file('settings.json')
  private current: Settings
  private listeners = new Set<(s: Settings) => void>()

  constructor() {
    let raw: unknown = {}
    try {
      if (fs.existsSync(this.path)) raw = JSON.parse(fs.readFileSync(this.path, 'utf8'))
    } catch (e) {
      log.warn('Settings file unreadable, using defaults', e)
      try {
        fs.copyFileSync(this.path, `${this.path}.corrupt`)
      } catch {
        /* ignore */
      }
    }
    this.current = sanitizeSettings(raw)
  }

  get(): Settings {
    return this.current
  }

  set(next: unknown): Settings {
    this.current = sanitizeSettings(next)
    try {
      writeAtomic(this.path, JSON.stringify(this.current, null, 2))
    } catch (e) {
      log.error('Failed to save settings', e)
    }
    for (const l of this.listeners) l(this.current)
    return this.current
  }

  update(patch: (s: Settings) => Settings): Settings {
    return this.set(patch(structuredClone(this.current)))
  }

  onChange(l: (s: Settings) => void): () => void {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }
}

export class HistoryStore {
  private path = file('sessions.json')
  private records: SessionRecord[] = []

  constructor() {
    try {
      if (fs.existsSync(this.path)) {
        const data = JSON.parse(fs.readFileSync(this.path, 'utf8'))
        if (Array.isArray(data)) this.records = data.slice(-100)
      }
    } catch {
      this.records = []
    }
  }

  list(): SessionRecord[] {
    return this.records.slice().reverse()
  }

  /** Adds records from another PC (skipping ones already here), keeping the newest 100. */
  merge(recs: SessionRecord[]): number {
    const known = new Set(this.records.map((r) => r.id))
    const fresh = recs.filter((r) => !known.has(r.id))
    this.records = [...this.records, ...fresh].sort((a, b) => a.startedAt - b.startedAt).slice(-100)
    try {
      writeAtomic(this.path, JSON.stringify(this.records))
    } catch (e) {
      log.error('Failed to save session history', e)
    }
    return fresh.length
  }

  add(rec: SessionRecord): void {
    this.records.push(rec)
    this.records = this.records.slice(-100)
    try {
      writeAtomic(this.path, JSON.stringify(this.records))
    } catch (e) {
      log.error('Failed to save session history', e)
    }
  }

  clear(): void {
    this.records = []
    try {
      fs.rmSync(this.path, { force: true })
    } catch {
      /* ignore */
    }
  }
}

import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { redactString, redactValue } from '../shared/redact'
import type { LogEntryForUi } from '../shared/types'

type Level = LogEntryForUi['level']

const ring: LogEntryForUi[] = []
const RING_MAX = 600
const KEEP_DAYS = 7
let stream: fs.WriteStream | null = null
let currentDay = ''

export function logDir(): string {
  return path.join(app.getPath('userData'), 'logs')
}

function ensureStream(): fs.WriteStream | null {
  const day = new Date().toISOString().slice(0, 10)
  if (stream && day === currentDay) return stream
  try {
    fs.mkdirSync(logDir(), { recursive: true })
    stream?.end()
    currentDay = day
    stream = fs.createWriteStream(path.join(logDir(), `nexus-${day}.log`), { flags: 'a' })
    pruneOldLogs()
  } catch {
    stream = null
  }
  return stream
}

function pruneOldLogs(): void {
  try {
    const files = fs.readdirSync(logDir()).filter((f) => /^nexus-\d{4}-\d{2}-\d{2}\.log$/.test(f)).sort()
    for (const f of files.slice(0, Math.max(0, files.length - KEEP_DAYS))) fs.rmSync(path.join(logDir(), f), { force: true })
  } catch {
    /* ignore */
  }
}

function format(arg: unknown): string {
  if (arg instanceof Error) return `${arg.name}: ${arg.message}`
  if (typeof arg === 'string') return arg
  try {
    return JSON.stringify(redactValue(arg))
  } catch {
    return String(arg)
  }
}

/** Every message is redacted before it reaches disk or the UI. Tokens are never logged. */
export function log(level: Level, scope: string, ...args: unknown[]): void {
  const message = redactString(args.map(format).join(' ')).slice(0, 4000)
  const entry: LogEntryForUi = { t: Date.now(), level, scope, message }
  ring.push(entry)
  if (ring.length > RING_MAX) ring.shift()
  const line = `${new Date(entry.t).toISOString()} ${level.toUpperCase().padEnd(5)} [${scope}] ${message}\n`
  ensureStream()?.write(line)
  if (!app.isPackaged) (level === 'error' ? console.error : console.log)(line.trimEnd())
}

export const logger = (scope: string) => ({
  debug: (...a: unknown[]) => log('debug', scope, ...a),
  info: (...a: unknown[]) => log('info', scope, ...a),
  warn: (...a: unknown[]) => log('warn', scope, ...a),
  error: (...a: unknown[]) => log('error', scope, ...a)
})

export function recentLogs(): LogEntryForUi[] {
  return ring.slice()
}

export function closeLog(): void {
  stream?.end()
  stream = null
}

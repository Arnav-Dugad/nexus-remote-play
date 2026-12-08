import { useEffect, useState } from 'react'
import type { IpcResult } from '../../../shared/ipc'

/**
 * Stale-while-revalidate cache for Xbox Live data.
 *
 * The last answer for each key is kept in memory and (per signed-in account) in localStorage, so
 * screens draw instantly on the next visit or app start and then refresh in the background.
 * Concurrent requests for one key share a single call.
 */

const PREFIX = 'nx.swr.'
/** Answers older than this are not shown at all (a stale screen is worse than a skeleton). */
const MAX_STALE_MS = 7 * 24 * 3600_000
/** A refresh is skipped when the last one finished this recently. */
const FRESH_MS = 30_000
/** Persisted entries kept per account (oldest dropped first). */
const MAX_PERSISTED = 60

interface Entry {
  at: number
  value: unknown
}

let scope = ''
const mem = new Map<string, Entry>()
const inflight = new Map<string, Promise<void>>()
const listeners = new Map<string, Set<() => void>>()
const failures = new Map<string, string>()

/** The current account's tag ('' when signed out). */
export const currentScope = (): string => scope

/** Short, non-reversible tag for the account, so cached data never mixes between accounts. */
export function scopeFor(xuid: string | undefined): string {
  if (!xuid) return ''
  let h = 2166136261
  for (const c of xuid) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  return h.toString(36)
}

/** Called when the account changes. Signing out removes every persisted answer. */
export function setCacheScope(xuid: string | undefined): void {
  const next = scopeFor(xuid)
  if (next === scope) return
  scope = next
  mem.clear()
  if (!next) {
    clearPersisted()
    // The daily play-minutes log (playLog.ts) goes too: nothing about the account stays behind.
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith('nx.playlog.')) localStorage.removeItem(k)
    } catch {
      /* storage unavailable */
    }
  }
  listeners.forEach((set) => set.forEach((fn) => fn()))
}

export function clearPersisted(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k)
  } catch {
    /* storage unavailable */
  }
}

const storageKey = (key: string) => `${PREFIX}${scope}.${key}`

function read(key: string): Entry | null {
  const hit = mem.get(key)
  if (hit) return hit
  if (!scope) return null
  try {
    const raw = localStorage.getItem(storageKey(key))
    if (!raw) return null
    const e = JSON.parse(raw) as Entry
    if (typeof e?.at !== 'number' || Date.now() - e.at > MAX_STALE_MS) return null
    mem.set(key, e)
    return e
  } catch {
    return null
  }
}

function write(key: string, value: unknown, persist: boolean): void {
  const e = { at: Date.now(), value }
  mem.set(key, e)
  if (persist && scope) {
    try {
      localStorage.setItem(storageKey(key), JSON.stringify(e))
      prune()
    } catch {
      // Quota: drop everything persisted for this account and keep going from memory.
      clearPersisted()
    }
  }
  listeners.get(key)?.forEach((fn) => fn())
}

function prune(): void {
  const mine = Object.keys(localStorage).filter((k) => k.startsWith(`${PREFIX}${scope}.`))
  if (mine.length <= MAX_PERSISTED) return
  const aged = mine.map((k) => ({ k, at: Number(JSON.parse(localStorage.getItem(k) ?? '{}').at) || 0 })).sort((a, b) => a.at - b.at)
  for (const { k } of aged.slice(0, mine.length - MAX_PERSISTED)) localStorage.removeItem(k)
}

/** Fetches (or joins the running fetch for) a key and stores a successful answer. */
export function revalidate<T>(key: string, fetcher: () => Promise<IpcResult<T>>, persist = true): Promise<void> {
  const running = inflight.get(key)
  if (running) return running
  const p = fetcher()
    .then((r) => {
      if (r.ok) {
        failures.delete(key)
        write(key, r.value, persist)
      } else {
        failures.set(key, r.error.message)
        listeners.get(key)?.forEach((fn) => fn())
      }
    })
    .catch(() => undefined)
    .finally(() => inflight.delete(key))
  inflight.set(key, p)
  return p
}

/** Stores an answer fetched elsewhere (e.g. the console list kept in the app store). */
export function remember(key: string, value: unknown): void {
  write(key, value, true)
}

/** The cached answer for a key, if any (used outside React, e.g. the command palette). */
export function peek<T>(key: string): T | undefined {
  return read(key)?.value as T | undefined
}

/**
 * Returns the last known value immediately (or undefined), revalidates in the background and
 * re-renders when the fresh answer arrives. `key` null pauses it. `error` is set only when there
 * is nothing to show.
 */
export function useSwr<T>(key: string | null, fetcher: () => Promise<IpcResult<T>>, opts: { persist?: boolean; refreshMs?: number } = {}): { data: T | undefined; error?: string; loading: boolean } {
  const [, bump] = useState(0)
  useEffect(() => {
    if (!key) return
    const fn = () => bump((n) => n + 1)
    let set = listeners.get(key)
    if (!set) listeners.set(key, (set = new Set()))
    set.add(fn)
    const hit = read(key)
    if (!hit || Date.now() - hit.at > FRESH_MS) void revalidate(key, fetcher, opts.persist ?? true)
    const t = opts.refreshMs ? setInterval(() => void revalidate(key, fetcher, opts.persist ?? true), opts.refreshMs) : undefined
    return () => {
      set!.delete(fn)
      if (t) clearInterval(t)
    }
    // The fetcher is identified by its key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, scope])
  if (!key) return { data: undefined, loading: false }
  const hit = read(key)
  const err = failures.get(key)
  return { data: hit?.value as T | undefined, error: hit ? undefined : err, loading: !hit && !err }
}

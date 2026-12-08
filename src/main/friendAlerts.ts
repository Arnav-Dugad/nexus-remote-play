import { Notification, type BrowserWindow } from 'electron'
import type { FriendInfo } from '../shared/types'
import { logger } from './log'

const log = logger('friends')

export interface FriendAlert {
  xuid: string
  title: string
  body: string
}

/**
 * What changed between two friend lists that is worth a notification: someone came online, or
 * started (or switched to) a game. Only friends in `scope` count. Exported for tests.
 */
export function friendChanges(before: FriendInfo[], after: FriendInfo[], scope: 'favorites' | 'all'): FriendAlert[] {
  const prev = new Map(before.map((f) => [f.xuid, f]))
  const out: FriendAlert[] = []
  for (const f of after) {
    if (scope === 'favorites' && !f.favorite) continue
    const p = prev.get(f.xuid)
    if (!p) continue // new on the list (first look, or just added): not a change in presence
    if (f.playing && f.playing !== p.playing) out.push({ xuid: f.xuid, title: `${f.gamertag} is playing`, body: f.playing })
    else if (f.online && !p.online) out.push({ xuid: f.xuid, title: `${f.gamertag} is online`, body: f.status && f.status !== 'Online' ? f.status : 'Say hi on Xbox.' })
  }
  return out
}

/**
 * Checks friends every two minutes while the app runs and shows a Windows notification for
 * changes, unless alerts are off, a stream is running, or the app is in front (Home shows it).
 */
export function watchFriends(opts: {
  load: () => Promise<FriendInfo[]>
  mode: () => 'off' | 'favorites' | 'all'
  signedIn: () => boolean
  streaming: () => boolean
  window: () => BrowserWindow | null
  onOpen: (xuid: string) => void
  intervalMs?: number
  firstCheckMs?: number
  /** Called with each notification after it is created (development checks). */
  onNotify?: (n: Notification, a: FriendAlert) => void
}): () => void {
  let last: FriendInfo[] | null = null
  const tick = async () => {
    const mode = opts.mode()
    if (mode === 'off' || !opts.signedIn()) {
      last = null
      return
    }
    // No requests at all while a stream runs: its bandwidth is the stream's. The next check after
    // the stream compares with the list from before it.
    if (opts.streaming()) return
    let now: FriendInfo[]
    try {
      now = await opts.load()
    } catch {
      return
    }
    const before = last
    last = now
    const win = opts.window()
    if (!before || (win && win.isFocused()) || !Notification.isSupported()) return
    const alerts = friendChanges(before, now, mode).slice(0, 3)
    for (const a of alerts) {
      const n = new Notification({ title: a.title, body: a.body, silent: false })
      n.on('click', () => opts.onOpen(a.xuid))
      opts.onNotify?.(n, a)
      n.show()
    }
    if (alerts.length) log.info(`Friend notifications: ${alerts.length}`)
  }
  const t = setInterval(() => void tick(), opts.intervalMs ?? 120_000)
  setTimeout(() => void tick(), opts.firstCheckMs ?? 15_000)
  return () => clearInterval(t)
}

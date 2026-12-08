import { describe, expect, it } from 'vitest'
import { compareVersions, fuzzyScore, holdTrigger, notesSince, releaseNotes, weekSummary } from '../src/renderer/src/lib/text'

describe('command palette matching', () => {
  it('ranks direct substring matches above scattered ones and rejects non-matches', () => {
    expect(fuzzyScore('play', 'Play on Living Room')).toBeGreaterThan(fuzzyScore('play', 'Picture layout'))
    expect(fuzzyScore('kbm', 'Keyboard & mouse: always on')).toBeGreaterThan(0) // initials match
    expect(fuzzyScore('kymo', 'Keyboard & mouse')).toBeGreaterThan(0)
    expect(fuzzyScore('zzz', 'Home')).toBe(-1)
    expect(fuzzyScore('', 'anything')).toBe(0)
  })

  it('prefers earlier and tighter matches', () => {
    expect(fuzzyScore('set', 'Settings')).toBeGreaterThan(fuzzyScore('set', 'Reset overlay settings'))
  })
})

describe('release notes', () => {
  const md = ['# Changelog', '', '## 1.2.0 (2026-01-02)', '', 'Intro line', '- one', '- two', '', '## 1.1.0 (2026-01-01)', '- old'].join('\n')

  it('extracts exactly one version section', () => {
    expect(releaseNotes(md, '1.2.0')).toBe('Intro line\n- one\n- two')
    expect(releaseNotes(md, '1.1.0')).toBe('- old')
    expect(releaseNotes(md, '9.9.9')).toBeNull()
  })

  it('does not confuse versions that share a prefix', () => {
    expect(releaseNotes('## 1.2.10 (x)\n- ten\n## 1.2.1 (y)\n- one', '1.2.1')).toBe('- one')
  })
})

describe('controller menu hold', () => {
  it('fires once after the hold time, never repeats while held, re-arms on release', () => {
    const t = holdTrigger(700)
    expect(t(true, 1000)).toBe(false)
    expect(t(true, 1650)).toBe(false)
    expect(t(true, 1700)).toBe(true)
    expect(t(true, 3000)).toBe(false)
    expect(t(false, 3050)).toBe(false)
    expect(t(true, 3100)).toBe(false)
    expect(t(true, 3800)).toBe(true)
  })
  it('a short tap never fires', () => {
    const t = holdTrigger(700)
    expect([t(true, 0), t(true, 300), t(false, 400), t(true, 500), t(true, 1100)]).toEqual([false, false, false, false, false])
  })
})

describe('weekly play summary', () => {
  const now = Date.UTC(2026, 11, 8, 12)
  const h = 3_600_000
  it('totals the last 7 days and names the most played game', () => {
    const s = weekSummary(
      [
        { startedAt: now - 2 * h, endedAt: now - h, summary: { title: 'Racer' } },
        { startedAt: now - 30 * h, endedAt: now - 28 * h - 12 * 60_000, summary: { title: 'Quest' } },
        { startedAt: now - 10 * 24 * h, endedAt: now - 10 * 24 * h + h, summary: { title: 'Old' } }
      ],
      now
    )
    expect(s).toBe('2 h 48 m played this week · mostly Quest')
  })
  it('counts only the part of a session inside the week and stays quiet with nothing played', () => {
    expect(weekSummary([{ startedAt: now - 7 * 24 * h - h, endedAt: now - 7 * 24 * h + 30 * 60_000, summary: {} }], now)).toBe('30 m played this week')
    expect(weekSummary([], now)).toBeNull()
    expect(weekSummary([{ startedAt: now - 2 * h, endedAt: now, summary: {} }], now)).toBe('2 h played this week')
    expect(weekSummary([{ startedAt: now - 30_000, endedAt: now, summary: {} }], now)).toBeNull()
  })
})

describe('"Record that" replay buffer', async () => {
  const { ReplayBuffer } = await import('../src/renderer/src/lib/replayBuffer')
  function harness() {
    let now = 0
    const timers: { at: number; fn: () => void; id: number }[] = []
    let nextId = 1
    const recs: FakeRec[] = []
    class FakeRec {
      ondataavailable: ((e: { data: Blob }) => void) | null = null
      onstop: (() => void) | null = null
      state = 'inactive'
      born = now
      start() {
        this.state = 'recording'
      }
      stop() {
        if (this.state === 'inactive') return
        this.state = 'inactive'
        this.ondataavailable?.({ data: new Blob(['tail']) })
        this.onstop?.()
      }
      tick() {
        if (this.state === 'recording') this.ondataavailable?.({ data: new Blob([`t${now}`]) })
      }
    }
    const buf = new ReplayBuffer(
      {
        stream: () => ({}) as MediaStream,
        createRecorder: () => {
          const r = new FakeRec()
          recs.push(r)
          return r
        },
        now: () => now,
        setTimer: (fn, ms) => {
          const id = nextId++
          timers.push({ at: now + ms, fn, id })
          return id
        },
        clearTimer: (id) => {
          const i = timers.findIndex((t) => t.id === id)
          if (i >= 0) timers.splice(i, 1)
        }
      },
      60_000
    )
    const advance = (ms: number) => {
      const end = now + ms
      for (let t = now + 1000; t <= end; t += 1000) {
        now = t
        for (const due of timers.filter((x) => x.at <= now)) {
          timers.splice(timers.indexOf(due), 1)
          due.fn()
        }
        recs.forEach((r) => r.tick())
      }
      now = end
    }
    return { buf, advance, recs }
  }

  it('always has at least half a period of history once warmed up', async () => {
    const { buf, advance } = harness()
    expect(buf.start()).toBe(true)
    advance(20_000)
    expect(buf.available()).toBe(20)
    advance(50_000) // t=70 s: slot A restarted at 60 s, slot B started at 30 s
    expect(buf.available()).toBe(40)
    advance(25_000) // t=95 s: B restarted at 90 s, A has 35 s
    expect(buf.available()).toBe(35)
  })

  it('saves the oldest recorder including its final chunk and keeps buffering', async () => {
    const { buf, advance, recs } = harness()
    buf.start()
    advance(45_000)
    const saved = await buf.save()
    expect(saved?.seconds).toBe(45)
    expect(saved?.blobs.length).toBe(46) // 45 one-second chunks + the tail flushed on stop
    expect(recs.filter((r) => r.state === 'recording').length).toBe(2) // B kept going, A restarted
    advance(5_000)
    expect(buf.available()).toBe(20) // B, started at 30 s
    buf.stop()
    expect(recs.every((r) => r.state === 'inactive')).toBe(true)
    expect(await buf.save()).toBeNull()
  })
})

describe('reconnect wording', async () => {
  const { reconnectReason } = await import('../src/engine/streamSession')
  it('never shows raw codes', () => {
    expect(reconnectReason('network-interrupted')).toBe('Connection lost')
    expect(reconnectReason('ice-failed')).toBe("Couldn't reach your console")
    expect(reconnectReason('something-new')).toBe('Connection problem')
  })
})

describe("what's new across skipped versions", () => {
  const md = '# Changelog\n\n## 1.3.0 (x)\n\n- three\n\n## 1.2.0 (x)\n\n- two\n\n## 1.1.0 (x)\n\n- one\n\n## 1.0.0 (x)\n\n- zero\n'
  it('lists every version newer than the last one seen, newest first', () => {
    expect(notesSince(md, '1.3.0', '1.1.0').sections.map((s) => s.version)).toEqual(['1.3.0', '1.2.0'])
    expect(notesSince(md, '1.3.0', '1.2.0').sections.map((s) => s.notes)).toEqual(['- three'])
  })
  it('falls back to the current version and caps long gaps', () => {
    expect(notesSince(md, '1.3.0', '').sections.map((s) => s.version)).toEqual(['1.3.0'])
    expect(notesSince(md, '1.3.0', '0.1.0').sections.map((s) => s.version)).toEqual(['1.3.0'])
    expect(notesSince(md, '1.3.0', '1.0.0', 2)).toMatchObject({ more: 1 })
  })
})

describe('version ordering', () => {
  it('compares numerically, not as text', () => {
    expect(compareVersions('0.10.0', '0.9.0')).toBeGreaterThan(0)
    expect(compareVersions('0.23.0', '0.23.0')).toBe(0)
    expect(compareVersions('1.0', '1.0.1')).toBeLessThan(0)
    expect(compareVersions('9.9.9', '0.23.0')).toBeGreaterThan(0)
  })
})

describe('console Home screen title', async () => {
  const { isHomeTitle } = await import('../src/renderer/src/screens/Stream')
  it('treats all-zero title IDs as the Home screen', () => {
    expect(isHomeTitle('00000000')).toBe(true)
    expect(isHomeTitle('0x0')).toBe(true)
    expect(isHomeTitle('0x1A2B')).toBe(false)
    expect(isHomeTitle(undefined)).toBe(false)
  })
})

describe('play statistics', async () => {
  const { playStats, formatDuration } = await import('../src/renderer/src/lib/stats')
  const now = new Date(2026, 11, 8, 20, 0).getTime()
  const h = 3_600_000
  const s = (start: number, mins: number, title?: string, res = '1920x1080', rtt = 2) => ({
    startedAt: start,
    endedAt: start + mins * 60_000,
    summary: { title, medianRttMs: rtt, stabilityScore: 90, resolutionsSeen: [{ resolution: res, seconds: mins * 60 }] }
  })
  it('totals time, ranks games, buckets days and measures 1080p share', () => {
    const st = playStats([s(now - 2 * h, 60, 'Racer'), s(now - 26 * h, 30, 'Quest', '1280x720', 8), s(now - 27 * h, 30, 'Racer'), s(now - 20 * 24 * h, 10, 'Old')], now)
    expect(st.sessions).toBe(4)
    expect(st.totalMs).toBe(130 * 60_000)
    expect(st.weekMs).toBe(120 * 60_000)
    expect(st.perGame.map((g) => g.name)).toEqual(['Racer', 'Quest', 'Old'])
    expect(st.days).toHaveLength(14)
    expect(st.days[13].ms).toBe(60 * 60_000)
    expect(st.days[12].ms).toBe(60 * 60_000)
    expect(st.hdShare).toBeCloseTo(100 / 130)
    expect(st.medianRttMs).toBe(2)
  })
  it('is empty-safe and formats durations', () => {
    expect(playStats([], now)).toMatchObject({ sessions: 0, totalMs: 0, hdShare: null, medianRttMs: null })
    expect(formatDuration(45 * 60_000)).toBe('45 m')
    expect(formatDuration(9_000)).toBe('9 s')
    expect(formatDuration(0)).toBe('0 m')
    expect(formatDuration(192 * 60_000)).toBe('3 h 12 m')
    expect(formatDuration(4739 * 60_000)).toBe('78 h')
    expect(formatDuration(120 * 60_000)).toBe('2 h')
  })
})

describe('connection advisor', async () => {
  const { adviseSession } = await import('../src/renderer/src/lib/advisor')
  const profiles = [
    { id: 'balanced', name: 'Balanced', resolution: '1080p' },
    { id: 'cinematic', name: 'Cinematic', resolution: '1080p-hq' },
    { id: 'long-distance', name: 'Long Distance', resolution: '1080p' }
  ]
  const rec = (summary: Record<string, unknown>, profileId = 'balanced') => ({ profileId, summary: { medianRttMs: 2, lossPct: 0, stabilityScore: 98, ...summary } })
  it('praises a clean 1080p session', () => {
    const a = adviseSession(rec({ resolutionsSeen: [{ resolution: '1920x1080', seconds: 200 }] }), { connection: 'wifi', profiles })
    expect(a).toEqual([{ tone: 'good', text: 'Great session: 1080p, 2 ms round trip and no stutter on Wi-Fi.' }])
  })
  it('suggests the HQ tier for a 720p session and Ethernet when already on HQ', () => {
    const low = adviseSession(rec({ requestedTier: '1080p', resolutionsSeen: [{ resolution: '1280x720', seconds: 120 }] }), { connection: 'wifi', profiles })
    expect(low[0]).toMatchObject({ tone: 'warn', action: { profileId: 'cinematic' } })
    const hq = adviseSession(rec({ requestedTier: '1080p-hq', resolutionsSeen: [{ resolution: '1280x720', seconds: 120 }] }, 'cinematic'), { connection: 'wifi', profiles })
    expect(hq[0].text).toContain('wired connection')
    expect(hq[0].action).toBeUndefined()
  })
  it('explains loss, 2.4 GHz stutter, relays and distance, at most two at a time', () => {
    expect(adviseSession(rec({ lossPct: 3.2 }), { connection: 'wifi', profiles })[0].text).toContain('3.2%')
    expect(adviseSession(rec({ stabilityScore: 60 }), { connection: 'wifi', band: '2.4 GHz', profiles })[0].text).toContain('5 GHz')
    const far = adviseSession(rec({ medianRttMs: 120, candidateType: 'relay', stabilityScore: 70 }), { connection: 'ethernet', profiles })
    expect(far).toHaveLength(2)
    expect(adviseSession(rec({ medianRttMs: 120 }), { connection: 'ethernet', profiles })[0].action).toEqual({ label: 'Use Long Distance', profileId: 'long-distance' })
  })
})

describe('Latency Lab', async () => {
  const { latencyBreakdown, CONSOLE_ESTIMATE_MS } = await import('../src/renderer/src/lib/latency')
  it('adds up measured parts without double-counting the buffer', () => {
    const b = latencyBreakdown([{ rttMs: 2, jitterBufferMs: 10, decodeMsAvg: 2, renderGpuMs: 0.5, receiveToPresentMs: 20 }], 165)!
    const by = Object.fromEntries(b.segments.map((s) => [s.key, s.ms]))
    expect(by.network).toBe(4)
    expect(by.buffer).toBe(10)
    expect(by.decode).toBe(10)
    expect(by.console).toBe(CONSOLE_ESTIMATE_MS)
    expect(by.display).toBeCloseTo(1000 / 165)
    expect(b.total).toBeCloseTo(4 + 8 + 10 + 10 + 1000 / 165)
    expect(b.verdict).toMatch(/console itself/)
  })
  it('averages samples, ignores gaps and needs a round trip', () => {
    const b = latencyBreakdown([{ rttMs: 100, jitterBufferMs: 30, decodeMsAvg: 3, renderGpuMs: null, receiveToPresentMs: null }, { rttMs: 120, jitterBufferMs: null, decodeMsAvg: 5, renderGpuMs: null, receiveToPresentMs: null }], 60)!
    expect(b.segments[0].ms).toBe(112)
    expect(b.segments[3].ms).toBe(4)
    expect(b.verdict).toMatch(/Noticeable/)
    expect(latencyBreakdown([{ rttMs: null, jitterBufferMs: 1, decodeMsAvg: 1, renderGpuMs: 1, receiveToPresentMs: 1 }], 60)).toBeNull()
  })
})

describe('image sizing', async () => {
  const { artUrl } = await import('../src/renderer/src/lib/text')
  it('sizes Store images only; Xbox Live images reject size parameters', () => {
    expect(artUrl('https://store-images.s-microsoft.com/image/apps.1', 200)).toBe('https://store-images.s-microsoft.com/image/apps.1?w=200&h=200')
    const eds = 'https://images-eds-ssl.xboxlive.com/image?url=abc'
    expect(artUrl(eds, 96)).toBe(eds)
    expect(artUrl('data:image/png;base64,xx', 96)).toBe('data:image/png;base64,xx')
  })
})

describe('Gamerscore milestones', async () => {
  const { nextMilestone } = await import('../src/renderer/src/lib/stats')
  it('aims for the next round number, with finer steps early on', () => {
    expect(nextMilestone(24_498)).toEqual({ target: 25_000, remaining: 502, pct: 90 })
    expect(nextMilestone(25_000)).toEqual({ target: 30_000, remaining: 5_000, pct: 0 })
    expect(nextMilestone(850)).toEqual({ target: 1_000, remaining: 150, pct: 85 })
    expect(nextMilestone(123_456).target).toBe(130_000)
  })
})

describe('What\'s new highlights', async () => {
  const { noteHighlights } = await import('../src/renderer/src/lib/text')
  it('takes bold headings and bold bullet leads, else the first bullet', () => {
    expect(noteHighlights('**Starts instantly**\n- Your games appear.\n\n**Friends page**\n- Everyone.')).toEqual(['Starts instantly', 'Friends page'])
    expect(noteHighlights('- **Popular with your friends** (Friends page): the games.')).toEqual(['Popular with your friends'])
    expect(noteHighlights('- Fixed the stream toolbar\'s game title.')).toEqual(["Fixed the stream toolbar's game title."])
  })
  it('gives every released version a highlight', async () => {
    const { readFileSync } = await import('node:fs')
    const md = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8')
    const { notesSince } = await import('../src/renderer/src/lib/text')
    const v = /^## (\d+\.\d+\.\d+)/m.exec(md)![1]
    for (const s of notesSince(md, v, '0.30.0', 80).sections) expect(noteHighlights(s.notes).length, s.version).toBeGreaterThan(0)
  })
})

describe('tips', async () => {
  const { TIPS, nextTip } = await import('../src/renderer/src/lib/tips')
  it('shows tips in order, skipping dismissed ones, then none', () => {
    expect(nextTip([])?.id).toBe(TIPS[0].id)
    expect(nextTip([TIPS[0].id])?.id).toBe(TIPS[1].id)
    expect(nextTip(TIPS.map((t) => t.id))).toBeNull()
    expect(new Set(TIPS.map((t) => t.id)).size).toBe(TIPS.length)
  })
})

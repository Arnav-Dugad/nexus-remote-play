import { describe, expect, it } from 'vitest'
import { fuzzyScore, holdTrigger, releaseNotes, weekSummary } from '../src/renderer/src/lib/text'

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

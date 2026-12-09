import { describe, expect, it } from 'vitest'
import { achievementView, formatRarity, rarityTier } from '../src/renderer/src/lib/achievements'
import { scopeFor } from '../src/renderer/src/lib/swr'
import { parsePresence } from '../src/main/xbox/xhome'
import type { AchievementInfo } from '../src/shared/types'

const a = (id: string, o: Partial<AchievementInfo>): AchievementInfo => ({ id, name: `A${id}`, description: `desc ${id}`, unlocked: false, gamerscore: 10, ...o })

describe('achievement hunter', () => {
  const list = [
    a('1', { rarity: 40 }),
    a('2', { rarity: 75, gamerscore: 5 }),
    a('3', { unlocked: true, unlockedAt: 100, rarity: 3 }),
    a('4', { unlocked: true, unlockedAt: 300, rarity: 0.4 }),
    a('5', { gamerscore: 100 }), // no rarity reported
    a('6', { name: 'Lighthouse keeper', rarity: 12 })
  ]

  it('puts the most commonly unlocked locked achievements first, unknown rarity last', () => {
    expect(achievementView(list, 'easiest').map((x) => x.id)).toEqual(['2', '1', '6', '5'])
  })

  it('sorts locked by Gamerscore, unlocked by date, rarest unlocked by percentage', () => {
    expect(achievementView(list, 'locked')[0].id).toBe('5')
    expect(achievementView(list, 'unlocked').map((x) => x.id)).toEqual(['4', '3'])
    expect(achievementView(list, 'rarest').map((x) => x.id)).toEqual(['4', '3'])
  })

  it('searches names and descriptions, case-insensitively', () => {
    expect(achievementView(list, 'easiest', 'LIGHTHOUSE').map((x) => x.id)).toEqual(['6'])
    expect(achievementView(list, 'unlocked', 'desc 3').map((x) => x.id)).toEqual(['3'])
    expect(achievementView(list, 'locked', 'nothing')).toEqual([])
  })

  it('describes rarity in plain language', () => {
    expect(rarityTier(0.5)).toBe('ultra')
    expect(rarityTier(9.9)).toBe('rare')
    expect(rarityTier(10)).toBeNull()
    expect(rarityTier(undefined)).toBeNull()
    expect(formatRarity(0.05)).toBe('<0.1%')
    expect(formatRarity(0.44)).toBe('0.4%')
    expect(formatRarity(42.6)).toBe('43%')
    expect(formatRarity(9.96)).toBe('9.9%')
  })
})

describe('instant cache', () => {
  it('scopes cached data per account without storing the XUID', () => {
    const k = scopeFor('2533274812345678')
    expect(k).toBe(scopeFor('2533274812345678'))
    expect(k).not.toBe(scopeFor('2533274812345679'))
    expect(k).not.toContain('2533274812345678')
    expect(scopeFor(undefined)).toBe('')
  })
})

describe('now playing (presence)', () => {
  // Shape observed from userpresence contract 3 (values made up).
  const raw = {
    xuid: '1',
    state: 'Online',
    devices: [
      {
        type: 'Scarlett',
        titles: [
          { id: '750323071', name: 'Home', placement: 'Background', state: 'Active', lastModified: '2026-12-08T16:05:40.0779257' },
          { id: '1234567', name: 'Some Game', placement: 'Full', state: 'Active', activity: { richPresence: 'Chapter 2' }, lastModified: '2026-12-08T16:05:40.0779257' }
        ]
      },
      { type: 'XboxOne', titles: [{ id: '99', name: '', placement: 'Full', state: 'Active' }] },
      { type: 'WindowsOneCore', titles: [{ id: '55', name: 'PC Game', placement: 'Full', state: 'Active' }] },
      { type: 'Scarlett', titles: [{ id: '1234567', name: 'Some Game', placement: 'Full', state: 'Active' }] }
    ]
  }

  it('keeps foreground console games only, once each, with their status line', () => {
    const out = parsePresence(raw)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ titleId: '1234567', name: 'Some Game', detail: 'Chapter 2', family: 'series' })
    expect(out[0].since).toBe(Date.parse('2026-12-08T16:05:40.0779257Z'))
  })

  it('survives missing or malformed answers', () => {
    expect(parsePresence(null)).toEqual([])
    expect(parsePresence({ devices: 'x' })).toEqual([])
    expect(parsePresence({ devices: [{ type: 'XboxOne', titles: [{ id: 'abc', name: 'x', placement: 'Full' }] }] })).toEqual([])
  })
})

describe('friends', async () => {
  const { filterFriends, compareGames } = await import('../src/renderer/src/lib/friends')
  const { parseFriends } = await import('../src/main/xbox/xhome')
  const f = (gamertag: string, online: boolean, playing?: string, favorite = false) => ({ xuid: gamertag, gamertag, online, favorite, status: playing ?? '', playing })
  const list = [f('Nova', true, 'Forza Horizon 5', true), f('Quiet', true), f('Maple', false)]

  it('filters by state and searches gamertags and games', () => {
    expect(filterFriends(list, 'online').map((x) => x.gamertag)).toEqual(['Nova', 'Quiet'])
    expect(filterFriends(list, 'playing').map((x) => x.gamertag)).toEqual(['Nova'])
    expect(filterFriends(list, 'favorites').map((x) => x.gamertag)).toEqual(['Nova'])
    expect(filterFriends(list, 'all', 'forza').map((x) => x.gamertag)).toEqual(['Nova'])
    expect(filterFriends(list, 'all', 'map').map((x) => x.gamertag)).toEqual(['Maple'])
  })

  it('pairs a friend’s games with yours by title ID, then by name', () => {
    const t = (titleId: string, name: string, progress?: number) => ({ titleId, name, devices: [], progress })
    const { games, shared } = compareGames([t('1', 'A', 10), t('2', 'B Game', 50), t('3', 'C', 5)], [t('1', 'A', 80), t('99', 'b game', 20)])
    expect(shared).toBe(2)
    expect(games[0].mine?.progress).toBe(80)
    expect(games[1].mine?.titleId).toBe('99')
    expect(games[2].mine).toBeUndefined()
  })

  it('reads Gamerscore and friendship date, never the real name', () => {
    const [p] = parseFriends([{ xuid: '123', gamertag: 'Tag', gamerScore: '610', friendedDateTimeUtc: '2026-10-03T16:30:55Z', presenceState: 'Offline', realName: 'Someone Real' } as never])
    expect(p.gamerscore).toBe(610)
    expect(p.friendsSince).toBe(Date.parse('2026-10-03T16:30:55Z'))
    expect(JSON.stringify(p)).not.toContain('Someone Real')
    expect(parseFriends([{ xuid: '1', gamertag: 'X', gamerScore: '' } as never])[0].gamerscore).toBeUndefined()
  })
})

describe('friend status text', async () => {
  const { tidyStatus } = await import('../src/main/xbox/xhome')
  it('shortens long "last seen" spans and drops empty app names', () => {
    expect(tidyStatus('Last seen 1276d ago: Home')).toBe('Last seen 3y ago: Home')
    expect(tidyStatus('Last seen 90d ago: Xbox App')).toBe('Last seen 3mo ago: Xbox App')
    expect(tidyStatus('Last seen 25d ago: Home')).toBe('Last seen 25d ago: Home')
    expect(tidyStatus('Last seen 312d ago:')).toBe('Last seen 10mo ago')
    expect(tidyStatus('Online')).toBe('Online')
  })
})

describe('recent unlocks', () => {
  it('groups the newest unlocks by day and totals the current month', async () => {
    const { recentUnlocks, unlockedAcross } = await import('../src/renderer/src/lib/achievements')
    const now = new Date(2026, 11, 8, 18, 0).getTime()
    const at = (d: number, h: number) => new Date(2026, 11, d, h, 0).getTime()
    const games = [
      { name: 'Game A', titleId: '1', list: [{ id: 'a1', name: 'One', description: '', unlocked: true, unlockedAt: at(8, 10), gamerscore: 10 }, { id: 'a2', name: 'Locked', description: '', unlocked: false, gamerscore: 50 }] },
      { name: 'Game B', titleId: '2', list: [{ id: 'b1', name: 'Two', description: '', unlocked: true, unlockedAt: at(7, 22), gamerscore: 20 }, { id: 'b2', name: 'Old', description: '', unlocked: true, unlockedAt: new Date(2026, 10, 30, 12).getTime(), gamerscore: 100 }] }
    ]
    const all = unlockedAcross(games)
    expect(all.map((a) => a.id)).toEqual(['a1', 'b1', 'b2'])
    const r = recentUnlocks(all, now)
    expect(r.days.map((d) => d.label).slice(0, 2)).toEqual(['Today', 'Yesterday'])
    expect(r.days[0].items[0]).toMatchObject({ name: 'One', game: 'Game A' })
    expect(r.month).toEqual({ count: 2, gamerscore: 30 })
  })
})

describe('friend notifications', async () => {
  const { friendChanges } = await import('../src/main/friendAlerts')
  const f = (xuid: string, online: boolean, playing?: string, favorite = true) => ({ xuid, gamertag: `G${xuid}`, online, favorite, status: playing ?? (online ? 'Online' : 'Last seen 2h ago'), playing })
  it('reports coming online and starting or switching games, nothing else', () => {
    const before = [f('1', false), f('2', true), f('3', true, 'Game A'), f('4', true, 'Game A'), f('5', true)]
    const after = [f('1', true), f('2', true, 'Game B'), f('3', true, 'Game C'), f('4', true, 'Game A'), f('5', false), f('6', true)]
    expect(friendChanges(before, after, 'all')).toEqual([
      { xuid: '1', title: 'G1 is online', body: 'Say hi on Xbox.' },
      { xuid: '2', title: 'G2 is playing', body: 'Game B' },
      { xuid: '3', title: 'G3 is playing', body: 'Game C' }
    ])
  })
  it('limits favourites mode to favourites', () => {
    const before = [f('1', false, undefined, false), f('2', false)]
    const after = [f('1', true, undefined, false), f('2', true, 'Game')]
    expect(friendChanges(before, after, 'favorites').map((a) => a.xuid)).toEqual(['2'])
  })
})

describe('easy wins', () => {
  it('picks the most commonly unlocked locked achievements, at most two per game', async () => {
    const { easyWins } = await import('../src/renderer/src/lib/achievements')
    const a = (id: string, rarity: number | undefined, unlocked = false, gamerscore = 10) => ({ id, name: id, description: '', unlocked, rarity, gamerscore })
    const games = [
      { name: 'A', titleId: '1', list: [a('a1', 90), a('a2', 80), a('a3', 70), a('a4', 99, true)] },
      { name: 'B', titleId: '2', list: [a('b1', 85), a('b2', undefined), a('b3', 85, false, 50)] }
    ]
    expect(easyWins(games, 6).map((x) => x.id)).toEqual(['a1', 'b3', 'b1', 'a2'])
    expect(easyWins(games, 2).map((x) => x.game)).toEqual(['A', 'B'])
  })
})

describe('game features', async () => {
  const { parseFeatures } = await import('../src/main/xbox/xhome')
  it('reads Xbox title attributes as plain-language features (shape seen on the real service)', () => {
    const f = parseFeatures([
      { name: 'XblOnlineMultiPlayer', applicablePlatforms: null, minimum: 2, maximum: 12 },
      { name: 'Capability4k', applicablePlatforms: ['Xbox'] },
      { name: 'CapabilityVRR', applicablePlatforms: ['Desktop'] },
      { name: '60fps', applicablePlatforms: ['Xbox'] },
      { name: '120fps', applicablePlatforms: ['Xbox'] },
      { name: 'ConsoleGen9Optimized', applicablePlatforms: null },
      { name: 'XblOnlineCoop', minimum: null, maximum: 4 },
      { name: 'XboxLive' }
    ])
    expect(f.map((x) => x.label)).toEqual(['Optimized for Xbox Series X|S', '4K Ultra HD', 'Up to 120 fps', 'Online multiplayer (2–12)', 'Online co-op (up to 4)'])
    expect(parseFeatures(null)).toEqual([])
  })
})

describe('which console is running what', async () => {
  const { runningOn } = await import('../src/renderer/src/lib/xbl')
  const np = [{ titleId: '1', name: 'Game', family: 'series' as const }]
  const sx = { consoleType: 'XboxSeriesX', powerState: 'On' }
  const one = { consoleType: 'XboxOneS', powerState: 'On' }
  it('maps presence to the one switched-on console of that family', () => {
    expect(runningOn(sx, np, [sx, one])?.name).toBe('Game')
    expect(runningOn(one, np, [sx, one])).toBeNull()
  })
  it('says nothing when two consoles of the family are on, or the console is asleep', () => {
    const ss = { consoleType: 'XboxSeriesS', powerState: 'On' }
    expect(runningOn(sx, np, [sx, ss])).toBeNull()
    expect(runningOn({ ...sx, powerState: 'ConnectedStandby' }, np, [sx])).toBeNull()
  })
})

describe('popular with friends', async () => {
  const { popularWithFriends } = await import('../src/renderer/src/lib/friends')
  const now = Date.UTC(2026, 11, 8)
  const day = 86_400_000
  const f = (xuid: string) => ({ xuid, gamertag: `G${xuid}`, online: false, favorite: false, status: '' })
  const t = (titleId: string, ago: number) => ({ titleId, name: `Game ${titleId}`, devices: [], lastPlayed: now - ago * day })
  it('ranks games by how many friends played them this month, then by recency', () => {
    const games = new Map([
      ['1', [t('a', 1), t('b', 3), t('old', 60)]],
      ['2', [t('a', 5), t('c', 2)]],
      ['3', [t('b', 0.5), t('a', 10)]]
    ])
    const r = popularWithFriends([f('1'), f('2'), f('3')], games, now)
    expect(r.map((g) => [g.titleId, g.players.length])).toEqual([['a', 3], ['b', 2], ['c', 1]])
    expect(r[0].players.map((p) => p.xuid)).toEqual(['1', '2', '3']) // most recent first
    expect(r.some((g) => g.titleId === 'old')).toBe(false)
  })
})

describe('friends who played a game', async () => {
  const { friendsWhoPlayed } = await import('../src/renderer/src/lib/friends')
  it('finds friends by title ID or name, most recent first', () => {
    const f = (xuid: string) => ({ xuid, gamertag: xuid, online: false, favorite: false, status: '' })
    const games = new Map([
      ['a', [{ titleId: '1', name: 'Forza Horizon 5', devices: [], lastPlayed: 10 }]],
      ['b', [{ titleId: '99', name: 'forza horizon 5', devices: [], lastPlayed: 20 }]],
      ['c', [{ titleId: '2', name: 'Other', devices: [] }]]
    ])
    expect(friendsWhoPlayed([f('a'), f('b'), f('c')], games, '1', 'Forza Horizon 5').map((x) => x.friend.xuid)).toEqual(['b', 'a'])
  })
})

describe('Xbox Live status', async () => {
  const { parseXboxStatus } = await import('../src/main/xboxStatus')
  const svc = (Name: string, level = 'None', scen: [string, string][] = []) => ({ Name, Status: { Name: level }, Scenarios: scen.map(([n, l]) => ({ Name: n, Status: { Name: l } })) })
  it('reads all-clear and problems (shape of servicestatusv6)', () => {
    expect(parseXboxStatus({ CoreServices: [svc('Account & profile'), svc('Cloud gaming & remote play')] }).ok).toBe(true)
    const bad = parseXboxStatus({ CoreServices: [svc('Account & profile'), svc('Cloud gaming & remote play', 'None', [['Launching cloud games', 'Limited'], ['Remote play', 'None']])] })
    expect(bad.ok).toBe(false)
    expect(bad.issues).toEqual([{ service: 'Cloud gaming & remote play', scenarios: ['Launching cloud games'], level: 'Limited' }])
    expect(parseXboxStatus(null).ok).toBe(true)
  })
  it('alerts only for areas that stop Remote Play', async () => {
    const { streamingIssues } = await import('../src/renderer/src/lib/xbl')
    const st = { ok: false, checkedAt: 0, issues: [{ service: 'Store & subscriptions', scenarios: [], level: 'Limited' }, { service: 'Account & profile', scenarios: ['Sign-in'], level: 'Major' }] }
    expect(streamingIssues(st).map((i) => i.service)).toEqual(['Account & profile'])
  })
})

describe('achievements unlocked this session', async () => {
  const { newUnlocks } = await import('../src/renderer/src/lib/sessionUnlocks')
  it('lists only achievements unlocked since the start, newest first', () => {
    const a = (id: string, unlocked: boolean, unlockedAt?: number) => ({ id, name: id, description: '', unlocked, unlockedAt, gamerscore: 10 })
    expect(newUnlocks(new Set(['1']), [a('1', true, 5), a('2', true, 10), a('3', true, 20), a('4', false)]).map((x) => x.id)).toEqual(['3', '2'])
  })
})

describe('setup check', async () => {
  const { setupChecks } = await import('../src/renderer/src/lib/setupCheck')
  const c = (o: object) => ({ serverId: 'S', name: 'Box', consoleType: 'XboxSeriesX', powerState: 'On', remotePlayEnabled: true, wakeSupported: true, ...o }) as never
  const probe = (o: object) => ({ interfaces: [], connectionType: 'wifi', wifi: { band: '5 GHz' }, tcpRttSamplesMs: [], tcpRttMedianMs: 20, tcpRttJitterMs: 1, ipv6Reachable: null, errors: [], ...o }) as never
  const base = { signedIn: true, consolesLoading: false, status: { ok: true, issues: [], checkedAt: 0 }, streamingIssues: [] as string[] }
  it('passes a healthy setup and flags each problem with its fix', () => {
    expect(setupChecks({ ...base, consoles: [c({})], probe: probe({}) }).every((x) => x.state === 'ok')).toBe(true)
    const bad = setupChecks({ ...base, streamingIssues: ['Account & profile'], consoles: [c({ remotePlayEnabled: false, name: 'XBOXONE' })], probe: probe({ wifi: { band: '2.4 GHz' } }) })
    expect(bad.map((x) => [x.id.split(':')[0], x.state])).toEqual([['signin', 'ok'], ['xbl', 'warn'], ['consoles', 'ok'], ['remote', 'fail'], ['net', 'warn']])
    // With another console ready, a console with remote features off is a note, not a failure.
    const mixed = setupChecks({ ...base, consoles: [c({}), c({ serverId: 'T', remotePlayEnabled: false })], probe: probe({}) })
    expect(mixed.find((x) => x.id === 'remote:T')?.state).toBe('warn')
    expect(bad[3].detail).toMatch(/Remote features/)
  })
  it('stops after sign-in when signed out, and waits while loading', () => {
    expect(setupChecks({ ...base, signedIn: false, consoles: [], probe: null })).toHaveLength(1)
    expect(setupChecks({ ...base, consolesLoading: true, consoles: [], probe: null }).filter((x) => x.state === 'pending').map((x) => x.id)).toEqual(['consoles', 'net'])
  })
})

describe('this week on Xbox (daily snapshots)', async () => {
  const { addSnapshot, playedSince } = await import('../src/renderer/src/lib/playLog')
  const t = (titleId: string, minutesPlayed: number) => ({ titleId, name: `G${titleId}`, devices: [], minutesPlayed })
  const day = (d: number) => new Date(2026, 11, d, 20).getTime()
  it('needs an older snapshot, then reports the difference per game', () => {
    let log = addSnapshot({}, [t('1', 100), t('2', 50)], day(1))
    expect(playedSince(log, day(1))).toBeNull()
    log = addSnapshot(log, [t('1', 160), t('2', 50), t('3', 400)], day(4))
    log = addSnapshot(log, [t('1', 190), t('2', 80), t('3', 420)], day(5))
    const w = playedSince(log, day(5))!
    expect(w.since).toBe('2026-12-01')
    expect(w.games.map((g) => [g.titleId, g.minutes])).toEqual([['1', 90], ['2', 30]]) // '3' wasn't in the baseline
    expect(w.total).toBe(120)
  })
  it('ignores snapshots older than a week and keeps 60 days', () => {
    let log = addSnapshot({}, [t('1', 10)], day(1))
    log = addSnapshot(log, [t('1', 70)], day(10))
    expect(playedSince(log, day(10))).toBeNull() // the only older snapshot is 9 days old
    const old = addSnapshot({ '2026-01-01': { '1': { name: 'x', minutes: 1 } } }, [t('1', 5)], day(10))
    expect(Object.keys(old)).toEqual(['2026-12-10'])
  })
})

describe('achievement guide links', async () => {
  const { guideLinks } = await import('../src/renderer/src/lib/achievements')
  it('builds HTTPS search links with the game and achievement', () => {
    const l = guideLinks('Forza Horizon 5', 'Keep Calm & Rally On')
    expect(l.video).toBe('https://www.youtube.com/results?search_query=Forza%20Horizon%205%20Keep%20Calm%20%26%20Rally%20On%20achievement%20guide')
    expect(l.tips.startsWith('https://www.trueachievements.com/searchresults.aspx?search=Forza%20Horizon%205')).toBe(true)
  })
})

it('head to head on shared games', async () => {
  const { compareGames, headToHead } = await import('../src/renderer/src/lib/friends')
  const t = (titleId: string, name: string, progress?: number) => ({ titleId, name, devices: [], progress })
  const { games } = compareGames(
    [t('1', 'A', 40), t('2', 'B', 90), t('3', 'C', 50), t('4', 'D', 100), t('5', 'E', 30), t('6', 'Only theirs', 70)],
    [t('1', 'A', 45), t('2', 'B', 10), t('3', 'C', 50), t('4', 'D', 100), t('5', 'E', undefined)]
  )
  const h = headToHead(games)
  expect(h).toMatchObject({ compared: 4, youLead: 1, theyLead: 1, tied: 2 })
  expect(h.closest?.game.name).toBe('A')
  expect(h.catchUp).toMatchObject({ you: 10, them: 90 })
  expect(h.best?.game.name).toBe('A')
  expect(headToHead([])).toMatchObject({ compared: 0, youLead: 0, closest: undefined })
})

it('reads the messages inbox without trusting odd links', async () => {
  const { parseInbox } = await import('../src/main/xbox/xhome')
  const msg = (id: string, sender: string, parts: unknown[], extra: Record<string, unknown> = {}) => ({
    conversationId: id,
    type: 'OneToOne',
    participants: ['111', sender === '0' ? '222' : sender],
    isRead: true,
    lastMessage: { sender, timestamp: `2026-12-0${id}T10:00:00.0000000Z`, contentPayload: { content: { parts } } },
    ...extra
  })
  const r = parseInbox(
    {
      totalCount: 4,
      unreadCount: 1,
      conversations: [
        msg('1', '0', [{ contentType: 'text', text: ' Free game this week ' }, { contentType: 'deeplink', buttonText: 'Get it', appUri: 'ms-windows-store://x', webUri: 'https://www.xbox.com/x' }]),
        msg('3', '333', [{ contentType: 'text', text: 'gg' }], { isRead: false }),
        msg('2', '111', [{ contentType: 'deeplink', buttonText: 'Bad', webUri: 'javascript:alert(1)' }]),
        { conversationId: '4', lastMessage: { isDeleted: true } }
      ]
    },
    '111'
  )
  expect(r.threads.map((t) => t.id)).toEqual(['3', '2', '1'])
  expect(r.threads[0]).toMatchObject({ from: '333', unread: true, text: 'gg', people: [{ xuid: '333' }], system: false })
  expect(r.threads[1]).toMatchObject({ from: 'you', text: '', link: undefined })
  expect(r.threads[2]).toMatchObject({ system: true, from: 'xbox', people: [], text: 'Free game this week', link: { label: 'Get it', url: 'https://www.xbox.com/x' } })
  expect(r.senders).toEqual(['333'])
  expect(r).toMatchObject({ unread: 1, total: 4 })
  expect(parseInbox(null, '1')).toEqual({ threads: [], senders: [], unread: 0, total: 0 })
})

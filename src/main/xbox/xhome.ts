import crypto from 'node:crypto'
import { HttpError, request } from '../http'
import { logger } from '../log'
import type { XboxAuth } from '../auth/xboxAuth'
import type {
  ConsoleInfo,
  AchievementInfo,
  AchievementSummary,
  PlayerProfile,
  FriendInfo,
  MessageInbox,
  MessageThread,
  NowPlaying,
  GameFeature,
  InstalledApp,
  TitleInfo,
  PowerCommand,
  ProvisionState,
  RemoteIceCandidate,
  ResolutionTier,
  SdpAnswer,
  SessionHandle,
  StartSessionOptions
} from '../../shared/types'

const log = logger('xhome')

/**
 * Client for Xbox home streaming ("xHome") on the gssv service, and for SmartGlass console
 * management (xccs). Endpoint shapes follow the behaviour documented by Greenlight and XStreaming
 * (MIT). All requests use the signed-in user's own tokens.
 */

// The resolution tier is requested through the client device profile. Values observed in public
// clients: android -> 720p, windows -> 1080p, tizen -> 1080p with a higher bitrate ceiling.
const OS_FOR_TIER: Record<ResolutionTier, string> = { '720p': 'android', '1080p': 'windows', '1080p-hq': 'tizen' }

export function deviceInfoHeader(tier: ResolutionTier): string {
  return JSON.stringify({
    appInfo: {
      env: {
        clientAppId: 'www.xbox.com',
        clientAppType: 'browser',
        clientAppVersion: '26.1.97',
        clientSdkVersion: '10.3.7',
        httpEnvironment: 'prod',
        sdkInstallId: ''
      }
    },
    dev: {
      hw: { make: 'Microsoft', model: 'unknown', sdktype: 'web' },
      os: { name: OS_FOR_TIER[tier], ver: '22631.2715', platform: 'desktop' },
      displayInfo: { dimensions: { widthInPixels: 1920, heightInPixels: 1080 }, pixelDensity: { dpiX: 1, dpiY: 1 } },
      browser: { browserName: 'chrome', browserVersion: '130.0' }
    }
  })
}

interface ActiveSession {
  path: string
  baseUri: string
  stopped: boolean
}

export class XHomeClient {
  private sessions = new Map<string, ActiveSession>()
  private consolesCache: { at: number; list: ConsoleInfo[] } | null = null

  constructor(private auth: XboxAuth) {}

  private async base(): Promise<{ baseUri: string; token: string }> {
    const t = await this.auth.getGssvToken()
    const region = t.regions.find((r) => r.isDefault) ?? t.regions[0]
    if (!region) throw new Error('Xbox streaming did not return a region for this account.')
    return { baseUri: region.baseUri.replace(/\/$/, ''), token: t.gsToken }
  }

  /** Authenticated gssv request with one automatic token refresh on 401/403. */
  private async gssv<T>(method: 'GET' | 'POST' | 'DELETE', pathOrUrl: string, body?: unknown, headers: Record<string, string> = {}, baseOverride?: string) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const { baseUri, token } = await this.base()
      const url = pathOrUrl.startsWith('http') ? pathOrUrl : `${baseOverride ?? baseUri}/${pathOrUrl.replace(/^\//, '')}`
      try {
        return await request<T>(url, {
          method,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...headers },
          body: body === undefined ? (method === 'POST' ? '' : undefined) : JSON.stringify(body),
          accept: [204],
          timeoutMs: 20000
        })
      } catch (e) {
        if (attempt === 0 && e instanceof HttpError && (e.status === 401 || e.status === 403)) {
          log.warn('gssv rejected token; refreshing streaming token')
          this.auth.invalidateStreamingToken()
          continue
        }
        throw e
      }
    }
    throw new Error('unreachable')
  }

  // ------------------------------------------------------------------------------------------
  // Consoles
  // ------------------------------------------------------------------------------------------

  async listConsoles(force = false): Promise<ConsoleInfo[]> {
    if (!force && this.consolesCache && Date.now() - this.consolesCache.at < 15000) return this.consolesCache.list

    const [streaming, smartglass] = await Promise.allSettled([this.listStreamingServers(), this.listSmartglassDevices()])
    const byId = new Map<string, ConsoleInfo>()
    if (streaming.status === 'fulfilled') for (const c of streaming.value) byId.set(c.serverId, c)
    else log.warn('Streaming console list failed', streaming.reason)

    if (smartglass.status === 'fulfilled') {
      for (const d of smartglass.value) {
        const existing = byId.get(d.serverId)
        if (existing) {
          byId.set(d.serverId, {
            ...existing,
            powerState: d.powerState !== 'Unknown' ? d.powerState : existing.powerState,
            wakeSupported: d.wakeSupported,
            storage: d.storage
          })
        } else {
          byId.set(d.serverId, d)
        }
      }
    } else log.warn('SmartGlass console list failed', smartglass.reason)

    if (streaming.status === 'rejected' && smartglass.status === 'rejected') throw streaming.reason
    const list = [...byId.values()]
    this.consolesCache = { at: Date.now(), list }
    log.info(`Found ${list.length} console(s)`)
    return list
  }

  private async listStreamingServers(): Promise<ConsoleInfo[]> {
    const res = await this.gssv<{ results?: { serverId: string; deviceName: string; consoleType: string; powerState: string; outOfHomeWarning?: boolean }[] }>(
      'GET',
      'v6/servers/home?mr=50',
      undefined,
      { 'X-MS-Device-Info': deviceInfoHeader('1080p') }
    )
    return (res.json?.results ?? []).map((r) => ({
      serverId: r.serverId,
      name: r.deviceName,
      consoleType: r.consoleType,
      powerState: r.powerState ?? 'Unknown',
      remotePlayEnabled: true,
      wakeSupported: r.powerState === 'ConnectedStandby',
      outOfHomeWarning: r.outOfHomeWarning
    }))
  }

  private smartglassHeaders(auth: string): Record<string, string> {
    return {
      Authorization: auth,
      'Accept-Language': 'en-US',
      skillplatform: 'RemoteManagement',
      'x-xbl-contract-version': '4',
      'x-xbl-client-name': 'XboxApp',
      'x-xbl-client-type': 'UWA',
      'x-xbl-client-version': '39.39.22001.0',
      'Content-Type': 'application/json'
    }
  }

  private async listSmartglassDevices(): Promise<ConsoleInfo[]> {
    const auth = await this.auth.webAuthorizationHeader()
    const res = await request<{
      result?: {
        id: string
        name: string
        consoleType: string
        powerState: string
        consoleStreamingEnabled?: boolean
        remoteManagementEnabled?: boolean
        storageDevices?: { totalSpaceBytes?: number; freeSpaceBytes?: number }[]
      }[]
    }>('https://xccs.xboxlive.com/lists/devices?queryCurrentDevice=false&includeStorageDevices=true', {
      headers: this.smartglassHeaders(auth)
    })
    return (res.json?.result ?? []).map((d) => {
      const total = d.storageDevices?.reduce((a, s) => a + (s.totalSpaceBytes ?? 0), 0)
      const free = d.storageDevices?.reduce((a, s) => a + (s.freeSpaceBytes ?? 0), 0)
      return {
        serverId: d.id,
        name: d.name,
        consoleType: d.consoleType,
        powerState: d.powerState ?? 'Unknown',
        remotePlayEnabled: d.consoleStreamingEnabled ?? false,
        wakeSupported: !!d.remoteManagementEnabled,
        storage: total ? { total, free } : undefined
      }
    })
  }

  // ------------------------------------------------------------------------------------------
  // Title history (title hub): the user's own recently played games
  // ------------------------------------------------------------------------------------------

  private titleCache: { at: number; list: TitleInfo[] } | null = null
  /** Title IDs Xbox Live had no record of (asked once per app run). */
  private unknownTitles = new Set<string>()
  private friendCache: { at: number; list: FriendInfo[] } | null = null
  private achievementCache = new Map<string, { at: number; value: AchievementSummary }>()

  async recentTitles(xuid: string, force = false): Promise<TitleInfo[]> {
    if (!force && this.titleCache && Date.now() - this.titleCache.at < 5 * 60_000) return this.titleCache.list
    const auth = await this.auth.webAuthorizationHeader()
    const res = await request<{ titles?: RawTitle[] }>(
      `https://titlehub.xboxlive.com/users/xuid(${encodeURIComponent(xuid)})/titles/titlehistory/decoration/image,productId,achievement?maxItems=40`,
      { headers: { Authorization: auth, 'x-xbl-contract-version': '2', 'Accept-Language': 'en-US' } }
    )
    const base = parseTitles(res.json?.titles ?? []).filter((t) => t.devices.some((d) => /xbox/i.test(d)))
    // Title history's own achievement numbers are often missing; the achievements service is the
    // reliable source (both modern and Xbox 360 games), and user statistics give real playtime.
    const [progress, minutes] = await Promise.all([this.achievementProgress(xuid).catch(() => new Map<string, AchievementProgress>()), this.minutesPlayed(xuid, base.map((t) => t.titleId)).catch(() => new Map<string, number>())])
    const list = mergeTitleProgress(base, progress, minutes)
    this.titleCache = { at: Date.now(), list }
    log.info(`Title history: ${list.length} console title(s)`)
    return list
  }

  /** The signed-in user's friends with presence. Cached for a minute; only the count is logged. */
  async friends(force = false): Promise<FriendInfo[]> {
    if (!force && this.friendCache && Date.now() - this.friendCache.at < 60_000) return this.friendCache.list
    const auth = await this.auth.webAuthorizationHeader()
    const res = await request<{ people?: RawPerson[] }>('https://peoplehub.xboxlive.com/users/me/people/friends/decoration/presenceDetail,preferredColor', {
      headers: { Authorization: auth, 'x-xbl-contract-version': '7', 'Accept-Language': 'en-US' }
    })
    const list = parseFriends(res.json?.people ?? [])
    this.friendCache = { at: Date.now(), list }
    log.info(`Friends: ${list.length} (${list.filter((f) => f.online).length} online)`)
    return list
  }

  private inboxCache: { at: number; value: MessageInbox } | null = null
  private peopleCache = new Map<string, { gamertag: string; picture?: string }>()

  /**
   * The Xbox messages inbox, read-only: each conversation's newest message, with gamertags
   * (friends from the friends list, anyone else by a profile lookup). Cached for 30 seconds;
   * never logged or written to disk.
   */
  async inbox(me: string, force = false): Promise<MessageInbox> {
    if (!force && this.inboxCache && Date.now() - this.inboxCache.at < 30_000) return this.inboxCache.value
    const auth = await this.auth.webAuthorizationHeader()
    const res = await request<unknown>('https://xblmessaging.xboxlive.com/network/xbox/users/me/inbox/primary?maxItems=40', {
      headers: { Authorization: auth, 'x-xbl-contract-version': '1', 'Accept-Language': 'en-US' }
    })
    const raw = parseInbox(res.json, me)
    for (const f of this.friendCache?.list ?? (await this.friends().catch(() => []))) this.peopleCache.set(f.xuid, { gamertag: f.gamertag, picture: f.picture })
    const unknown = [...new Set(raw.threads.flatMap((t) => t.people.map((p) => p.xuid)).concat(raw.senders))].filter((x) => !this.peopleCache.has(x)).slice(0, 100)
    if (unknown.length) {
      const r = await request<{ profileUsers?: { id?: string; settings?: { id?: string; value?: string }[] }[] }>('https://profile.xboxlive.com/users/batch/profile/settings', {
        method: 'POST',
        headers: { Authorization: auth, 'x-xbl-contract-version': '2', 'Accept-Language': 'en-US', 'Content-Type': 'application/json' },
        body: JSON.stringify({ userIds: unknown, settings: ['Gamertag', 'GameDisplayPicRaw'] })
      }).catch(() => undefined)
      for (const u of r?.json?.profileUsers ?? []) {
        const get = (k: string) => u.settings?.find((x) => x.id === k)?.value
        if (u.id && get('Gamertag')) this.peopleCache.set(u.id, { gamertag: get('Gamertag')!, picture: get('GameDisplayPicRaw') })
      }
    }
    const name = (x: string) => this.peopleCache.get(x)?.gamertag ?? 'Xbox player'
    const threads = raw.threads.map((t) => ({
      ...t,
      people: t.people.map((p) => ({ xuid: p.xuid, gamertag: name(p.xuid), picture: this.peopleCache.get(p.xuid)?.picture })),
      from: t.from === 'you' || t.from === 'xbox' ? t.from : name(t.from)
    }))
    const value = { threads, unread: raw.unread, total: raw.total }
    this.inboxCache = { at: Date.now(), value }
    return value
  }

  private playerTitleCache = new Map<string, { at: number; list: TitleInfo[] }>()

  /**
   * Another player's (a friend's) recently played games with achievement progress, on any device.
   * What Xbox Live returns depends on their privacy settings. Cached for five minutes per player.
   */
  async playerTitles(xuid: string): Promise<TitleInfo[]> {
    if (!/^\d{1,20}$/.test(xuid)) throw new Error('Invalid player')
    const hit = this.playerTitleCache.get(xuid)
    if (hit && Date.now() - hit.at < 300_000) return hit.list
    const auth = await this.auth.webAuthorizationHeader()
    const [res, progress] = await Promise.all([
      request<{ titles?: RawTitle[] }>(`https://titlehub.xboxlive.com/users/xuid(${xuid})/titles/titlehistory/decoration/image,productId,achievement?maxItems=30`, {
        headers: { Authorization: auth, 'x-xbl-contract-version': '2', 'Accept-Language': 'en-US' }
      }),
      this.achievementProgress(xuid).catch(() => new Map<string, AchievementProgress>())
    ])
    const list = mergeTitleProgress(parseTitles(res.json?.titles ?? []), progress, new Map())
    if (this.playerTitleCache.size > 30) this.playerTitleCache.clear()
    this.playerTitleCache.set(xuid, { at: Date.now(), list })
    return list
  }

  private featureCache = new Map<string, GameFeature[]>()

  /** A game's Xbox features from its title details (cached for the app run; they rarely change). */
  async titleFeatures(xuid: string, titleId: string): Promise<GameFeature[]> {
    if (!/^\d{1,12}$/.test(titleId)) throw new Error('Invalid title ID')
    const hit = this.featureCache.get(titleId)
    if (hit) return hit
    const auth = await this.auth.webAuthorizationHeader()
    const res = await request<{ titles?: { detail?: { attributes?: unknown } }[] }>(
      `https://titlehub.xboxlive.com/users/xuid(${encodeURIComponent(xuid)})/titles/titleid(${titleId})/decoration/detail`,
      { headers: { Authorization: auth, 'x-xbl-contract-version': '2', 'Accept-Language': 'en-US' } }
    )
    const list = parseFeatures(res.json?.titles?.[0]?.detail?.attributes)
    this.featureCache.set(titleId, list)
    return list
  }

  private presenceCache: { at: number; list: NowPlaying[] } | null = null

  /** Games in the foreground on the user's consoles (their own presence). Cached for 20 seconds. */
  async nowPlaying(): Promise<NowPlaying[]> {
    if (this.presenceCache && Date.now() - this.presenceCache.at < 20_000) return this.presenceCache.list
    const auth = await this.auth.webAuthorizationHeader()
    const res = await request<unknown>('https://userpresence.xboxlive.com/users/me?level=all', {
      headers: { Authorization: auth, 'x-xbl-contract-version': '3', 'Accept-Language': 'en-US' }
    })
    const list = parsePresence(res.json)
    this.presenceCache = { at: Date.now(), list }
    return list
  }

  private profileCache: { at: number; value: PlayerProfile } | null = null
  private colorCache = new Map<string, string>()

  /** The primary colour from an Xbox profile colour file (public, on Xbox's download host only). */
  private async profileColor(url?: string): Promise<string | undefined> {
    url = url?.replace(/^http:\/\/dlassets\.xboxlive\.com\//i, 'https://dlassets-ssl.xboxlive.com/')
    if (!url || !PROFILE_COLOR_URL.test(url)) return undefined
    const hit = this.colorCache.get(url)
    if (hit) return hit
    const res = await request<{ primaryColor?: string }>(url, { timeoutMs: 8000 })
    const c = parseProfileColor(res.json)
    if (c) this.colorCache.set(url, c)
    return c
  }

  /** Gamertag, Gamerscore and gamerpic of the signed-in player (cached for five minutes). */
  async profile(force = false): Promise<PlayerProfile> {
    if (!force && this.profileCache && Date.now() - this.profileCache.at < 300_000) return this.profileCache.value
    const auth = await this.auth.webAuthorizationHeader()
    const res = await request<{ profileUsers?: { settings?: { id?: string; value?: string }[] }[] }>(
      'https://profile.xboxlive.com/users/me/profile/settings?settings=Gamertag,Gamerscore,GameDisplayPicRaw,PreferredColor',
      { headers: { Authorization: auth, 'x-xbl-contract-version': '3', 'Accept-Language': 'en-US' } }
    )
    const settings = res.json?.profileUsers?.[0]?.settings ?? []
    const value = parseProfile(settings)
    const color = await this.profileColor(settings.find((s) => s.id === 'PreferredColor')?.value).catch(() => undefined)
    if (color) value.color = color
    this.profileCache = { at: Date.now(), value }
    return value
  }

  /** The user's achievements for one title (modern Xbox titles). Cached for two minutes per title. */
  async achievements(xuid: string, titleId: string, force = false): Promise<AchievementSummary> {
    if (!/^\d{1,12}$/.test(titleId)) throw new Error('Invalid title ID')
    const hit = this.achievementCache.get(titleId)
    if (!force && hit && Date.now() - hit.at < 120_000) return hit.value
    const auth = await this.auth.webAuthorizationHeader()
    const res = await request<{ achievements?: RawAchievement[] }>(
      `https://achievements.xboxlive.com/users/xuid(${encodeURIComponent(xuid)})/achievements?titleId=${titleId}&maxItems=1000`,
      // Contract 4 is the one that includes each achievement's rarity.
      { headers: { Authorization: auth, 'x-xbl-contract-version': '4', 'Accept-Language': 'en-US' } }
    )
    const value = parseAchievements(titleId, res.json?.achievements ?? [])
    this.achievementCache.set(titleId, { at: Date.now(), value })
    return value
  }

  /** Unlocked achievements and Gamerscore per title, from the achievements service (modern + Xbox 360). */
  private async achievementProgress(xuid: string): Promise<Map<string, AchievementProgress>> {
    const auth = await this.auth.webAuthorizationHeader()
    const fetchAll = async (contract: string) => {
      const out: unknown[] = []
      let token = ''
      for (let page = 0; page < 6; page++) {
        const res = await request<{ titles?: unknown[]; pagingInfo?: { continuationToken?: string | null } }>(
          `https://achievements.xboxlive.com/users/xuid(${encodeURIComponent(xuid)})/history/titles?maxItems=1000${token ? `&continuationToken=${encodeURIComponent(token)}` : ''}`,
          { headers: { Authorization: auth, 'x-xbl-contract-version': contract, 'Accept-Language': 'en-US' } }
        )
        out.push(...(res.json?.titles ?? []))
        token = res.json?.pagingInfo?.continuationToken ?? ''
        if (!token) break
      }
      return out
    }
    const [modern, x360] = await Promise.all([fetchAll('2').catch(() => []), fetchAll('1').catch(() => [])])
    return parseAchievementHistory(modern, x360)
  }

  /** Minutes played per title (Xbox Live user statistics), in batches of 50. */
  private async minutesPlayed(xuid: string, titleIds: string[]): Promise<Map<string, number>> {
    const auth = await this.auth.webAuthorizationHeader()
    const out = new Map<string, number>()
    for (let i = 0; i < titleIds.length; i += 50) {
      const res = await request<unknown>('https://userstats.xboxlive.com/batch', {
        method: 'POST',
        headers: { Authorization: auth, 'x-xbl-contract-version': '2', 'Content-Type': 'application/json' },
        body: JSON.stringify({ arrangebyfield: 'xuid', xuids: [xuid], stats: titleIds.slice(i, i + 50).map((id) => ({ name: 'MinutesPlayed', titleid: id })) })
      })
      for (const [k, v] of parseMinutesPlayed(res.json)) out.set(k, v)
    }
    return out
  }

  async lookupTitle(xuid: string, titleId: string): Promise<TitleInfo | null> {
    if (!/^[0-9A-Fa-fx]{1,20}$/.test(titleId)) return null
    const id = /^0x/i.test(titleId) || /[A-Fa-f]/.test(titleId) ? String(parseInt(titleId.replace(/^0x/i, ''), 16)) : titleId
    if (/^0+$/.test(id)) return null // the console's Home screen, not a game
    const cached = this.titleCache?.list.find((t) => t.titleId === id)
    if (cached) return cached
    if (this.unknownTitles.has(id)) return null
    const auth = await this.auth.webAuthorizationHeader()
    let res: Awaited<ReturnType<typeof request<{ titles?: RawTitle[] }>>>
    try {
      res = await request<{ titles?: RawTitle[] }>(`https://titlehub.xboxlive.com/users/xuid(${encodeURIComponent(xuid)})/titles/titleid(${id})/decoration/image,productId,achievement`, {
        headers: { Authorization: auth, 'x-xbl-contract-version': '2', 'Accept-Language': 'en-US' }
      })
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) {
        this.unknownTitles.add(id)
        return null
      }
      throw e
    }
    const found = parseTitles(res.json?.titles ?? [])[0] ?? null
    if (!found) this.unknownTitles.add(id)
    return found
  }

  async power(serverId: string, command: PowerCommand): Promise<void> {
    const auth = await this.auth.webAuthorizationHeader()
    await request('https://xccs.xboxlive.com/commands', {
      method: 'POST',
      headers: this.smartglassHeaders(auth),
      body: JSON.stringify({
        destination: 'Xbox',
        type: 'Power',
        command,
        sessionId: crypto.randomUUID(),
        sourceId: 'com.microsoft.smartglass',
        parameters: [],
        linkedXboxId: serverId
      })
    })
    this.consolesCache = null
    log.info(`Power command ${command} sent`)
  }

  /** Games and apps installed on a console (SmartGlass), most recently used first. */
  async installedApps(serverId: string): Promise<InstalledApp[]> {
    const auth = await this.auth.webAuthorizationHeader()
    const res = await request<{ result?: RawInstalled[] }>(`https://xccs.xboxlive.com/lists/installedApps?deviceId=${encodeURIComponent(serverId)}`, { headers: this.smartglassHeaders(auth) })
    const list = parseInstalled(res.json?.result ?? [])
    log.info(`Installed on console: ${list.length} item(s)`)
    return list
  }

  /** Asks the console to open a game or app by its Store product ID (needs Remote features on the console). */
  async launchTitle(serverId: string, productId: string): Promise<void> {
    if (!STORE_ID.test(productId)) throw new Error('Invalid product ID')
    const auth = await this.auth.webAuthorizationHeader()
    await request('https://xccs.xboxlive.com/commands', {
      method: 'POST',
      headers: this.smartglassHeaders(auth),
      body: JSON.stringify({
        destination: 'Xbox',
        type: 'Shell',
        command: 'ActivateApplicationWithOneStoreProductId',
        sessionId: crypto.randomUUID(),
        sourceId: 'com.microsoft.smartglass',
        parameters: [{ oneStoreProductId: productId }],
        linkedXboxId: serverId
      })
    })
    log.info(`Launch command sent for ${productId}`)
  }

  // ------------------------------------------------------------------------------------------
  // Streaming sessions
  // ------------------------------------------------------------------------------------------

  private session(id: string): ActiveSession {
    const s = this.sessions.get(id)
    if (!s) throw new Error('This streaming session is no longer active.')
    return s
  }

  async startSession(opts: StartSessionOptions): Promise<SessionHandle> {
    const { baseUri } = await this.base()
    const tzOffset = -new Date().getTimezoneOffset()
    const res = await this.gssv<{ sessionPath: string; sessionId?: string }>(
      'POST',
      'v5/sessions/home/play',
      {
        clientSessionId: '',
        titleIds: [],
        systemUpdateGroup: '',
        settings: {
          nanoVersion: 'V3;WebrtcTransport.dll',
          enableTextToSpeech: false,
          highContrast: 0,
          locale: opts.locale,
          useIceConnection: false,
          timezoneOffsetMinutes: tzOffset,
          sdkType: 'web',
          osName: OS_FOR_TIER[opts.resolution]
        },
        serverId: opts.serverId,
        fallbackRegionNames: []
      },
      { 'X-MS-Device-Info': deviceInfoHeader(opts.resolution) }
    )
    const sessionPath = res.json.sessionPath.replace(/^\//, '')
    const sessionId = sessionPath.split('/').pop() ?? sessionPath
    this.sessions.set(sessionId, { path: sessionPath, baseUri, stopped: false })
    log.info(`Session created (${opts.resolution} tier requested)`)
    return { sessionId, sessionPath }
  }

  async waitProvisioned(sessionId: string, timeoutMs = 120000): Promise<ProvisionState> {
    const s = this.session(sessionId)
    const deadline = Date.now() + timeoutMs
    let connectSent = false
    let last = ''
    while (Date.now() < deadline) {
      if (s.stopped) throw new Error('Session was cancelled.')
      const res = await this.gssv<{ state: ProvisionState; errorDetails?: { code?: string; message?: string } }>('GET', `${s.path}/state`, undefined, {}, s.baseUri)
      const state = res.json?.state ?? 'Provisioning'
      if (state !== last) log.info(`Session state: ${state}`)
      last = state
      if (state === 'Provisioned') return state
      if (state === 'Failed') {
        const code = res.json?.errorDetails?.code ?? 'Unknown'
        throw new SessionFailedError(code, res.json?.errorDetails?.message ?? 'The console could not start streaming.')
      }
      if (state === 'ReadyToConnect' && !connectSent) {
        connectSent = true
        const userToken = await this.auth.getTransferToken()
        await this.gssv('POST', `${s.path}/connect`, { userToken }, {}, s.baseUri)
      }
      await new Promise((r) => setTimeout(r, 1000))
    }
    throw new Error('The console did not become ready in time. Make sure it is on or in Sleep mode with remote features enabled.')
  }

  private async pollExchange<T>(s: ActiveSession, path: string, timeoutMs = 30000): Promise<T> {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (s.stopped) throw new Error('Session was cancelled.')
      const res = await this.gssv<{ exchangeResponse?: string; errorDetails?: { code?: string; message?: string } }>('GET', path, undefined, {}, s.baseUri)
      if (res.status === 200 && res.json?.exchangeResponse) return JSON.parse(res.json.exchangeResponse) as T
      if (res.json?.errorDetails) throw new SessionFailedError(res.json.errorDetails.code ?? 'Exchange', res.json.errorDetails.message ?? 'Negotiation failed')
      await new Promise((r) => setTimeout(r, 500))
    }
    throw new Error('Timed out while negotiating the stream with the console.')
  }

  async exchangeSdp(sessionId: string, sdp: string): Promise<SdpAnswer> {
    const s = this.session(sessionId)
    await this.gssv(
      'POST',
      `${s.path}/sdp`,
      {
        messageType: 'offer',
        sdp,
        configuration: {
          chatConfiguration: {
            bytesPerSample: 2,
            expectedClipDurationMs: 20,
            format: { codec: 'opus', container: 'webm' },
            numChannels: 1,
            sampleFrequencyHz: 24000
          },
          chat: { minVersion: 1, maxVersion: 1 },
          control: { minVersion: 1, maxVersion: 3 },
          input: { minVersion: 1, maxVersion: 8 },
          message: { minVersion: 1, maxVersion: 1 }
        }
      },
      {},
      s.baseUri
    )
    const answer = await this.pollExchange<SdpAnswer>(s, `${s.path}/sdp`)
    if (!answer?.sdp) throw new SessionFailedError(String(answer?.status ?? 'NoSdp'), 'The console did not accept the stream configuration.')
    return answer
  }

  async exchangeIce(sessionId: string, candidates: RemoteIceCandidate[]): Promise<RemoteIceCandidate[]> {
    const s = this.session(sessionId)
    await this.gssv('POST', `${s.path}/ice`, { messageType: 'iceCandidate', candidate: candidates }, {}, s.baseUri)
    const remote = await this.pollExchange<RemoteIceCandidate[]>(s, `${s.path}/ice`)
    return Array.isArray(remote) ? remote : []
  }

  async keepalive(sessionId: string): Promise<void> {
    const s = this.session(sessionId)
    await this.gssv('POST', `${s.path}/keepalive`, undefined, {}, s.baseUri)
  }

  async stop(sessionId: string): Promise<void> {
    const s = this.sessions.get(sessionId)
    if (!s) return
    s.stopped = true
    this.sessions.delete(sessionId)
    try {
      await this.gssv('DELETE', s.path, undefined, {}, s.baseUri)
      log.info('Session stopped')
    } catch (e) {
      log.warn('Session stop request failed (the console will time the session out)', e)
    }
  }

  /** Whether a streaming session is running (or being set up). */
  hasActiveSession(): boolean {
    return this.sessions.size > 0
  }

  /** Drops everything cached about the signed-in account (sign-out, delete all data). */
  forgetAccount(): void {
    this.consolesCache = this.titleCache = null
    this.friendCache = this.inboxCache = this.presenceCache = this.profileCache = null
    this.achievementCache.clear()
    this.peopleCache.clear()
    this.playerTitleCache.clear()
  }

  async stopAll(): Promise<void> {
    await Promise.allSettled([...this.sessions.keys()].map((id) => this.stop(id)))
  }
}

interface RawTitle {
  titleId?: string | number
  name?: string
  displayImage?: string
  devices?: string[]
  titleHistory?: { lastTimePlayed?: string }
  images?: { url?: string; type?: string }[]
  productId?: string
  productIds?: unknown[]
  bingId?: string
  achievement?: { totalAchievements?: number; progressPercentage?: number; currentAchievements?: number; currentGamerscore?: number; totalGamerscore?: number }
}

interface RawPerson {
  xuid?: string
  gamertag?: string
  modernGamertag?: string
  displayPicRaw?: string
  isFavorite?: boolean
  presenceState?: string
  presenceText?: string
  presenceDetails?: { IsGame?: boolean; IsPrimary?: boolean; PresenceText?: string; RichPresenceText?: string; State?: string }[]
  gamerScore?: string | number
  friendedDateTimeUtc?: string
}

interface RawAchievement {
  id?: string | number
  name?: string
  description?: string
  lockedDescription?: string
  isSecret?: boolean
  progressState?: string
  progression?: { timeUnlocked?: string }
  mediaAssets?: { type?: string; url?: string }[]
  rewards?: { type?: string; value?: string }[]
  rarity?: { currentPercentage?: number }
}

/** Normalises achievements; exported for tests. */
export function parseAchievements(titleId: string, raw: RawAchievement[]): AchievementSummary {
  const list: AchievementInfo[] = raw
    .filter((a) => a && a.id !== undefined && typeof a.name === 'string')
    .map((a) => {
      const unlocked = /^achieved$/i.test(a.progressState ?? '')
      const at = a.progression?.timeUnlocked ? Date.parse(a.progression.timeUnlocked) : NaN
      const gs = Number(a.rewards?.find((r) => /gamerscore/i.test(r.type ?? ''))?.value ?? 0)
      const rarity = a.rarity?.currentPercentage
      return {
        id: String(a.id),
        name: (a.name as string).slice(0, 120),
        description: (unlocked ? a.description : a.isSecret ? 'Secret achievement' : (a.lockedDescription ?? a.description))?.slice(0, 300) ?? '',
        unlocked,
        unlockedAt: unlocked && Number.isFinite(at) && at > 0 ? at : undefined,
        gamerscore: Number.isFinite(gs) && gs > 0 ? Math.round(gs) : 0,
        icon: safeGamerpic(a.mediaAssets?.find((m) => /icon/i.test(m.type ?? ''))?.url),
        rarity: typeof rarity === 'number' && Number.isFinite(rarity) ? Math.min(100, Math.max(0, rarity)) : undefined
      }
    })
  const locked = list.filter((a) => !a.unlocked).sort((a, b) => (b.rarity ?? -1) - (a.rarity ?? -1))
  const unlocked = list.filter((a) => a.unlocked).sort((a, b) => (b.unlockedAt ?? 0) - (a.unlockedAt ?? 0))
  return {
    titleId,
    earned: unlocked.length,
    total: list.length,
    gamerscore: unlocked.reduce((n, a) => n + a.gamerscore, 0),
    maxGamerscore: list.reduce((n, a) => n + a.gamerscore, 0),
    list: [...locked, ...unlocked]
  }
}

/** Profile settings (Gamertag, Gamerscore, GameDisplayPicRaw) to a PlayerProfile. Exported for tests. */
export function parseProfile(settings: { id?: string; value?: string }[]): PlayerProfile {
  const get = (id: string) => settings.find((s) => s.id === id)?.value
  const score = Number(get('Gamerscore'))
  return {
    gamertag: (get('Gamertag') ?? '').slice(0, 32),
    gamerscore: Number.isFinite(score) && score > 0 ? Math.round(score) : 0,
    picture: safeGamerpic(get('GameDisplayPicRaw'))
  }
}

const PROFILE_COLOR_URL = /^https:\/\/dlassets-ssl\.xboxlive\.com\/public\/content\/ppl\/colors\/\d{5}\.json$/

/** The primary colour of a profile colour file, as six lower-case hex digits. Exported for tests. */
export function parseProfileColor(json: unknown): string | undefined {
  const c = (json as { primaryColor?: unknown })?.primaryColor
  return typeof c === 'string' && /^[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : undefined
}

/** Only HTTPS pictures from Xbox image hosts (the renderer CSP allows exactly these). */
function safeGamerpic(u?: string): string | undefined {
  if (!u) return undefined
  try {
    const url = new URL(u.replace(/^http:/i, 'https:'))
    if (url.hostname === 'images-eds.xboxlive.com') url.hostname = 'images-eds-ssl.xboxlive.com'
    return url.protocol === 'https:' && url.hostname === 'images-eds-ssl.xboxlive.com' ? url.toString() : undefined
  } catch {
    return undefined
  }
}

// Xbox Live title attributes, in the order they are shown. Platform-specific ones count only when
// they apply to Xbox (or name no platform).
const FEATURES: [id: string, label: string, kind: GameFeature['kind'], players?: true][] = [
  ['ConsoleGen9Optimized', 'Optimized for Xbox Series X|S', 'visual'],
  ['Capability4k', '4K Ultra HD', 'visual'],
  ['120fps', 'Up to 120 fps', 'visual'],
  ['60fps', 'Up to 60 fps', 'visual'],
  ['CapabilityHDR', 'HDR', 'visual'],
  ['RayTracing', 'Ray tracing', 'visual'],
  ['CapabilityXboxEnhanced', 'Xbox One X Enhanced', 'visual'],
  ['DolbyAtmos', 'Dolby Atmos', 'audio'],
  ['DTSX', 'DTS:X', 'audio'],
  ['SpatialSound', 'Spatial sound', 'audio'],
  ['SinglePlayer', 'Single player', 'play'],
  ['XblOnlineMultiPlayer', 'Online multiplayer', 'play', true],
  ['XblOnlineCoop', 'Online co-op', 'play', true],
  ['XblLocalCoop', 'Couch co-op', 'play', true],
  ['XblLocalMultiPlayer', 'Couch multiplayer', 'play', true],
  ['SharedSplitScreen', 'Split screen', 'play'],
  ['XblCrossPlatformMultiPlayer', 'Cross-platform multiplayer', 'play'],
  ['XblCrossPlatformCoop', 'Cross-platform co-op', 'play'],
  ['XPA', 'Xbox Play Anywhere', 'service'],
  ['XblCloudSaves', 'Cloud saves', 'service']
]

/** Turns title-detail attributes into plain-language features. Exported for tests. */
export function parseFeatures(attributes: unknown): GameFeature[] {
  if (!Array.isArray(attributes)) return []
  const byName = new Map<string, { applicablePlatforms?: unknown; minimum?: unknown; maximum?: unknown }>()
  for (const a of attributes as { name?: unknown }[]) if (a && typeof a.name === 'string') byName.set(a.name, a as never)
  const out: GameFeature[] = []
  for (const [id, label, kind, players] of FEATURES) {
    const a = byName.get(id)
    if (!a) continue
    if (Array.isArray(a.applicablePlatforms) && a.applicablePlatforms.length && !a.applicablePlatforms.includes('Xbox')) continue
    const min = Number(a.minimum)
    const max = Number(a.maximum)
    const range = players && Number.isFinite(max) && max > 1 ? ` (${Number.isFinite(min) && min > 1 && min < max ? `${min}–${max}` : `up to ${max}`})` : ''
    out.push({ id, label: label + range, kind })
  }
  // A game that reaches 120 fps needn't also say 60 fps.
  return out.some((f) => f.id === '120fps') ? out.filter((f) => f.id !== '60fps') : out
}

/** The console Home screen's title ID (always running in the background; not a game). */
const HOME_TITLE_ID = '750323071'

/**
 * Foreground games on the user's consoles from their own presence (userpresence, contract 3).
 * Only console devices (Scarlett = Series X|S, XboxOne/Durango = Xbox One); the Home screen,
 * background apps and unnamed titles are skipped; one entry per title. Exported for tests.
 */
export function parsePresence(json: unknown): NowPlaying[] {
  const devices = (json as { devices?: unknown })?.devices
  if (!Array.isArray(devices)) return []
  const out: NowPlaying[] = []
  for (const d of devices as { type?: unknown; titles?: unknown }[]) {
    const type = typeof d?.type === 'string' ? d.type : ''
    const family = /^scarlett$/i.test(type) ? 'series' : /^(xboxone|durango)$/i.test(type) ? 'one' : null
    if (!family || !Array.isArray(d.titles)) continue
    for (const t of d.titles as { id?: unknown; name?: unknown; placement?: unknown; state?: unknown; lastModified?: unknown; activity?: { richPresence?: unknown } }[]) {
      const id = typeof t?.id === 'string' || typeof t?.id === 'number' ? String(t.id) : ''
      const name = typeof t?.name === 'string' ? t.name.trim() : ''
      if (!/^\d{1,12}$/.test(id) || id === HOME_TITLE_ID || !name) continue
      if (!/^(full|fill)$/i.test(String(t.placement ?? '')) || !/^active$/i.test(String(t.state ?? 'Active'))) continue
      if (out.some((o) => o.titleId === id)) continue
      const rich = typeof t.activity?.richPresence === 'string' ? t.activity.richPresence.trim().slice(0, 120) : ''
      const since = typeof t.lastModified === 'string' ? Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(t.lastModified) ? t.lastModified : `${t.lastModified}Z`) : NaN
      out.push({ titleId: id, name: name.slice(0, 120), ...(rich ? { detail: rich } : {}), family, ...(Number.isFinite(since) ? { since } : {}) })
    }
  }
  return out
}

/**
 * Xbox's "Last seen 1276d ago: Home" made readable ("Last seen 3y ago: Home"); a trailing empty
 * app name ("Last seen 312d ago:") is dropped. Exported for tests.
 */
export function tidyStatus(text: string): string {
  return text
    .trim()
    .replace(/(\d+)d ago/i, (m, d: string) => {
      const days = Number(d)
      if (days >= 365) return `${Math.floor(days / 365)}y ago`
      if (days >= 60) return `${Math.floor(days / 30)}mo ago`
      return m
    })
    .replace(/:\s*$/, '')
}

/** Normalises peoplehub friends: online first (players before idlers), then favourites, then by name. Exported for tests. */
export function parseFriends(raw: RawPerson[]): FriendInfo[] {
  return raw
    .filter((p) => p && typeof p.xuid === 'string' && /^\d{1,20}$/.test(p.xuid) && typeof (p.modernGamertag ?? p.gamertag) === 'string')
    .map((p) => {
      const online = /^online$/i.test(p.presenceState ?? '')
      const game = online ? p.presenceDetails?.find((d) => d.IsGame && /active/i.test(d.State ?? 'Active')) : undefined
      const playing = game?.PresenceText?.trim() || undefined
      const gsNum = Number(p.gamerScore)
      const gs = p.gamerScore !== undefined && p.gamerScore !== '' && Number.isFinite(gsNum) && gsNum >= 0 ? Math.round(gsNum) : undefined
      const sinceMs = p.friendedDateTimeUtc ? Date.parse(p.friendedDateTimeUtc) : NaN
      const since = Number.isFinite(sinceMs) && sinceMs > 0 ? sinceMs : undefined
      return {
        xuid: p.xuid as string,
        gamertag: String(p.modernGamertag ?? p.gamertag).slice(0, 32),
        picture: safeGamerpic(p.displayPicRaw),
        online,
        favorite: p.isFavorite === true,
        status: tidyStatus(playing ?? p.presenceText ?? (online ? 'Online' : 'Offline')).slice(0, 80),
        playing,
        ...(gs !== undefined ? { gamerscore: gs } : {}),
        ...(since !== undefined ? { friendsSince: since } : {})
      }
    })
    .sort((a, b) => Number(b.online) - Number(a.online) || Number(!!b.playing) - Number(!!a.playing) || Number(b.favorite) - Number(a.favorite) || a.gamertag.localeCompare(b.gamertag))
}

interface RawInstalled {
  name?: string
  titleId?: number | string
  oneStoreProductId?: string
  isGame?: boolean
  contentType?: string
  sizeInBytes?: number
  lastActiveTime?: string
  parentId?: string | null
}

/** Normalises installed apps: real titles only (no add-ons), most recently used first. Exported for tests. */
export function parseInstalled(raw: RawInstalled[]): InstalledApp[] {
  // The console reports one placeholder date for apps never opened since setup: a date shared by
  // three or more entries is treated as unknown rather than shown as "played".
  const seen = new Map<string, number>()
  for (const a of raw) if (a?.lastActiveTime) seen.set(a.lastActiveTime.slice(0, 10), (seen.get(a.lastActiveTime.slice(0, 10)) ?? 0) + 1)
  return raw
    .filter((a) => a && typeof a.name === 'string' && a.name.trim() && a.titleId !== undefined && !a.parentId && (a.contentType ?? 'Game') !== 'Dlc')
    .map((a) => {
      const last = a.lastActiveTime && (seen.get(a.lastActiveTime.slice(0, 10)) ?? 0) < 3 ? Date.parse(a.lastActiveTime) : NaN
      return {
        name: (a.name as string).slice(0, 140),
        titleId: String(a.titleId),
        productId: typeof a.oneStoreProductId === 'string' && /^[0-9A-Z]{12}$/.test(a.oneStoreProductId) ? a.oneStoreProductId : undefined,
        isGame: a.isGame === true || /^game$/i.test(a.contentType ?? ''),
        sizeBytes: typeof a.sizeInBytes === 'number' && a.sizeInBytes > 0 ? a.sizeInBytes : 0,
        lastActive: Number.isFinite(last) && last > 0 ? last : undefined
      }
    })
    .sort((a, b) => (b.lastActive ?? 0) - (a.lastActive ?? 0) || a.name.localeCompare(b.name))
}

export interface AchievementProgress {
  earned: number
  total?: number
  gamerscore: number
  maxGamerscore: number
}

/** Merges the achievements service's per-title history (contract 2 modern, contract 1 Xbox 360). Exported for tests. */
export function parseAchievementHistory(modern: unknown[], x360: unknown[]): Map<string, AchievementProgress> {
  const map = new Map<string, AchievementProgress>()
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0)
  for (const raw of modern) {
    const t = raw as { titleId?: number | string; earnedAchievements?: number; currentGamerscore?: number; maxGamerscore?: number }
    if (t?.titleId === undefined) continue
    map.set(String(t.titleId), { earned: num(t.earnedAchievements), gamerscore: num(t.currentGamerscore), maxGamerscore: num(t.maxGamerscore) })
  }
  for (const raw of x360) {
    const t = raw as { titleId?: number | string; currentAchievements?: number; totalAchievements?: number; currentGamerscore?: number; totalGamerscore?: number }
    if (t?.titleId === undefined || map.has(String(t.titleId))) continue
    map.set(String(t.titleId), { earned: num(t.currentAchievements), total: num(t.totalAchievements) || undefined, gamerscore: num(t.currentGamerscore), maxGamerscore: num(t.totalGamerscore) })
  }
  return map
}

/** MinutesPlayed values from a userstats batch response. Exported for tests. */
export function parseMinutesPlayed(json: unknown): Map<string, number> {
  const out = new Map<string, number>()
  const lists = (json as { statlistscollection?: { stats?: { titleid?: string; name?: string; value?: string }[] }[] })?.statlistscollection ?? []
  for (const l of lists)
    for (const s of l.stats ?? []) {
      const v = Number(s.value)
      if (s.name === 'MinutesPlayed' && s.titleid && Number.isFinite(v) && v > 0) out.set(String(s.titleid), Math.round(v))
    }
  return out
}

/**
 * Real numbers for each recent game: achievements from the achievements service (falling back to
 * title history's own figures), Gamerscore-based progress like the Xbox app, and minutes played.
 */
export function mergeTitleProgress(titles: TitleInfo[], progress: Map<string, AchievementProgress>, minutes: Map<string, number>): TitleInfo[] {
  return titles.map((t) => {
    const p = progress.get(t.titleId)
    const hub = t.achievements
    const ach = p
      ? { earned: p.earned, total: p.total ?? hub?.total, gamerscore: p.gamerscore, maxGamerscore: p.maxGamerscore || hub?.maxGamerscore || 0 }
      : hub
    const pct = ach && ach.maxGamerscore > 0 ? Math.min(100, Math.round((ach.gamerscore / ach.maxGamerscore) * 100)) : t.progress
    return { ...t, achievements: ach, progress: pct, minutesPlayed: minutes.get(t.titleId) ?? t.minutesPlayed }
  })
}

const STORE_ID = /^[0-9A-Z]{12}$/

/** The Store product ID: the productId decoration when present, else the Bing ID (the same BigId for console games). */
function storeProductId(t: RawTitle): string | undefined {
  const fromList = Array.isArray(t.productIds) ? t.productIds.map((p) => (typeof p === 'string' ? p : (p as { productId?: string })?.productId)).find((p) => typeof p === 'string') : undefined
  return [t.productId, fromList, t.bingId].find((p): p is string => typeof p === 'string' && STORE_ID.test(p))
}

/** Normalises title hub entries; box art is forced to HTTPS. Exported for tests. */
export function parseTitles(raw: RawTitle[]): TitleInfo[] {
  const https = (u?: string) => (u && /^https?:\/\//i.test(u) ? u.replace(/^http:/i, 'https:') : undefined)
  return raw
    .filter((t) => t && t.titleId !== undefined && typeof t.name === 'string')
    .map((t) => {
      const box = t.images?.find((i) => /boxart|poster|tile/i.test(i.type ?? ''))?.url
      const last = t.titleHistory?.lastTimePlayed ? Date.parse(t.titleHistory.lastTimePlayed) : NaN
      return {
        titleId: String(t.titleId),
        name: t.name as string,
        image: https(box ?? t.displayImage),
        lastPlayed: Number.isFinite(last) ? last : undefined,
        devices: Array.isArray(t.devices) ? t.devices.map(String) : [],
        productId: storeProductId(t),
        achievements:
          (t.achievement?.totalAchievements ?? 0) > 0
            ? {
                earned: Math.max(0, Math.round(t.achievement?.currentAchievements ?? 0)),
                total: Math.round(t.achievement!.totalAchievements!),
                gamerscore: Math.max(0, Math.round(t.achievement?.currentGamerscore ?? 0)),
                maxGamerscore: Math.max(0, Math.round(t.achievement?.totalGamerscore ?? 0))
              }
            : undefined,
        progress: (t.achievement?.totalAchievements ?? 0) > 0 && Number.isFinite(t.achievement?.progressPercentage) ? Math.min(100, Math.max(0, Math.round(t.achievement!.progressPercentage!))) : undefined
      }
    })
    .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
}

export class SessionFailedError extends Error {
  constructor(
    public code: string,
    message: string
  ) {
    super(message)
    this.name = 'SessionFailedError'
  }
}

/**
 * Reads the xblmessaging inbox (contract 1). People are XUIDs here (gamertags are filled in later);
 * `from` is 'you', 'xbox' (sender "0") or the sender's XUID. Only https web links are kept.
 * Exported for tests.
 */
export function parseInbox(json: unknown, me: string): { threads: MessageThread[]; senders: string[]; unread: number; total: number } {
  const j = (json ?? {}) as { totalCount?: number; unreadCount?: number; conversations?: unknown[] }
  const senders: string[] = []
  const threads: MessageThread[] = []
  for (const c of j.conversations ?? []) {
    const conv = c as { conversationId?: string; type?: string; participants?: unknown[]; isRead?: boolean; timestamp?: string; lastMessage?: { sender?: string; timestamp?: string; isDeleted?: boolean; contentPayload?: { content?: { parts?: unknown[] } } } }
    const m = conv.lastMessage
    if (!conv.conversationId || !m || m.isDeleted) continue
    const parts = (m.contentPayload?.content?.parts ?? []) as { contentType?: string; text?: string; buttonText?: string; webUri?: string }[]
    const text = parts
      .filter((p) => p.contentType === 'text' && typeof p.text === 'string')
      .map((p) => p.text!.trim())
      .filter(Boolean)
      .join('\n')
      .slice(0, 2000)
    const deeplink = parts.find((p) => (p.contentType === 'deeplink' || p.contentType === 'weblink') && typeof p.webUri === 'string' && /^https:\/\/[^\s]+$/i.test(p.webUri))
    const sender = String(m.sender ?? '')
    const people = (conv.participants ?? []).map(String).filter((x) => /^\d{1,20}$/.test(x) && x !== me)
    const system = sender === '0'
    if (!system && sender && sender !== me && /^\d{1,20}$/.test(sender)) senders.push(sender)
    threads.push({
      id: conv.conversationId,
      people: system ? [] : people.map((xuid) => ({ xuid, gamertag: '' })),
      group: conv.type === 'Group' || people.length > 1,
      system,
      text,
      from: system ? 'xbox' : sender === me ? 'you' : sender,
      link: deeplink ? { label: (deeplink.buttonText ?? '').trim().slice(0, 60) || 'Open link', url: deeplink.webUri! } : undefined,
      at: Date.parse(m.timestamp ?? conv.timestamp ?? '') || 0,
      unread: conv.isRead === false
    })
  }
  threads.sort((a, b) => b.at - a.at)
  return { threads, senders, unread: Number(j.unreadCount) || threads.filter((t) => t.unread).length, total: Number(j.totalCount) || threads.length }
}

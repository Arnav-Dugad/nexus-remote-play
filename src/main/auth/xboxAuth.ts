import { BrowserWindow, session as electronSession } from 'electron'
import crypto from 'node:crypto'
import { HttpError, request } from '../http'
import { logger } from '../log'
import type { SecureStore } from '../stores'
import type { AccountInfo } from '../../shared/types'
import type { AuthEvent } from '../../shared/ipc'
import { exportSigningKey, generateSigningKey, importSigningKey, pkcePair, signRequest, type Jwk, type SigningKey } from './signer'

const log = logger('auth')

/**
 * Microsoft / Xbox Live authentication.
 *
 * Two legitimate flows are supported. In both, the user signs in on Microsoft's own web page;
 * NEXUS never sees or stores the account password.
 *  1. "xal"         – Xbox app SISU flow (proof-of-possession signed requests + PKCE), sign-in page opened
 *                     in an isolated window that has no access to NEXUS internals.
 *  2. "device-code" – OAuth 2.0 device authorization grant: the user enters a short code at
 *                     https://www.microsoft.com/link in any browser.
 *
 * Public client identifiers below are the ones used by Microsoft's own Xbox clients; they are public
 * values (not secrets) and are used the same way by Greenlight / XStreaming (MIT). Only refresh tokens,
 * the device signing key and the most recent SISU token are persisted, encrypted with Windows DPAPI.
 */
const XAL_APP = {
  AppId: '000000004c20a908',
  TitleId: '328178078',
  RedirectUri: 'ms-xal-000000004c20a908://auth'
}
const MSAL_CLIENT_ID = '1f907974-e22b-4810-a9de-d9647380c97e'
const MSAL_SCOPE = 'xboxlive.signin openid profile offline_access'

interface StoredUserToken {
  access_token: string
  refresh_token: string
  expires_at: number
}

interface XToken {
  Token: string
  NotAfter: string
  DisplayClaims?: { xui?: { uhs?: string; gtg?: string; xid?: string }[] }
}

interface SisuToken {
  DeviceToken: string
  UserToken: XToken
  TitleToken?: XToken
  AuthorizationToken: XToken
}

interface Credentials {
  version: 1
  method: 'xal' | 'device-code'
  jwk?: Jwk
  user: StoredUserToken
  sisu?: SisuToken
  gamertag?: string
  xuid?: string
  /** The Xbox Live web token (valid for hours), kept so a restart needn't wait for a new one. */
  web?: XToken
  /** The streaming (gssv) token and its regions, kept for the same reason. */
  gssv?: GssvToken
}

export interface GssvRegion {
  name: string
  baseUri: string
  isDefault: boolean
  networkTestHostname?: string
}

export interface GssvToken {
  gsToken: string
  regions: GssvRegion[]
  expiresAt: number
  market?: string
}

export class AuthError extends Error {
  constructor(
    public code: string,
    message: string
  ) {
    super(message)
    this.name = 'AuthError'
  }
}

const XERR: Record<string, string> = {
  '2148916233': 'This Microsoft account does not have an Xbox profile yet. Sign in once at xbox.com to create one, then try again.',
  '2148916235': 'Xbox Live is not available in the country of this account.',
  '2148916236': 'This account needs adult verification on xbox.com before it can sign in.',
  '2148916237': 'This account needs adult verification on xbox.com before it can sign in.',
  '2148916238': 'This is a child account. An adult must add it to a Microsoft family group before it can sign in.',
  '2148916227': 'This account has been banned from Xbox Live.'
}

function xstsError(e: unknown): Error {
  if (e instanceof HttpError && e.status === 401) {
    try {
      const body = JSON.parse(e.body) as { XErr?: number }
      const msg = body.XErr ? XERR[String(body.XErr)] : undefined
      if (msg) return new AuthError('xsts', msg)
    } catch {
      /* ignore */
    }
    return new AuthError('expired', 'Your Xbox sign-in has expired. Please sign in again.')
  }
  return e as Error
}

const secondsLeft = (iso: string) => (new Date(iso).getTime() - Date.now()) / 1000

export class XboxAuth {
  private creds: Credentials | null = null
  private key: SigningKey | null = null
  private webToken: XToken | null = null
  private webInflight: Promise<XToken> | null = null
  private gssvInflight: Promise<GssvToken> | null = null
  private gssvXsts: XToken | null = null
  private gssv: GssvToken | null = null
  private refreshing: Promise<void> | null = null
  private authWindow: BrowserWindow | null = null
  private deviceCodeAbort: AbortController | null = null
  private listeners = new Set<(e: AuthEvent) => void>()
  /** Lower bound for device-code polling; Microsoft's `interval` is always respected above this. */
  minPollIntervalMs = 1000

  private loaded = false

  // Credentials are read lazily: Windows DPAPI (safeStorage) is only available after the app is
  // ready, and every caller arrives later through IPC.
  constructor(private store: SecureStore) {}

  private ensureLoaded(): void {
    if (this.loaded) return
    this.loaded = true
    this.creds = this.store.load<Credentials>()
    if (this.creds?.version !== 1) this.creds = null
    // A saved web token is reused while it has a comfortable margin left.
    if (this.creds?.web?.Token && secondsLeft(this.creds.web.NotAfter) > 600) this.webToken = this.creds.web
    if (this.creds?.gssv?.gsToken && this.creds.gssv.expiresAt - Date.now() > 600_000 && Array.isArray(this.creds.gssv.regions)) this.gssv = this.creds.gssv
    if (this.creds?.jwk) {
      try {
        this.key = importSigningKey(this.creds.jwk)
      } catch {
        this.key = null
      }
    }
  }

  onEvent(l: (e: AuthEvent) => void): () => void {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }

  private emit(e: AuthEvent): void {
    for (const l of this.listeners) l(e)
  }

  account(): AccountInfo {
    this.ensureLoaded()
    if (!this.creds) return { signedIn: false }
    return { signedIn: true, gamertag: this.creds.gamertag, xuid: this.creds.xuid, method: this.creds.method }
  }

  signOut(): void {
    this.loaded = true
    this.creds = null
    this.key = null
    this.webToken = null
    this.gssvXsts = null
    this.gssv = null
    this.store.clear()
    void electronSession.fromPartition('nexus-auth').clearStorageData()
    this.emit({ type: 'status', account: this.account() })
    log.info('Signed out; local credentials deleted')
  }

  private persist(): void {
    if (this.creds) this.store.save(this.creds)
  }

  // ------------------------------------------------------------------------------------------
  // Flow 1: Xbox app SISU flow
  // ------------------------------------------------------------------------------------------

  private signingKey(): SigningKey {
    if (!this.key) this.key = generateSigningKey()
    return this.key
  }

  private async signedPost<T>(url: string, payload: unknown, extraHeaders: Record<string, string> = {}): Promise<{ json: T; headers: Headers }> {
    const body = JSON.stringify(payload)
    const signature = signRequest(this.signingKey(), url, '', body)
    const res = await request<T>(url, {
      method: 'POST',
      body,
      headers: {
        'Content-Type': 'application/json',
        'x-xbl-contract-version': '1',
        'Cache-Control': 'no-store, must-revalidate, no-cache',
        Signature: signature,
        ...extraHeaders
      }
    })
    return { json: res.json, headers: res.headers }
  }

  private async deviceToken(): Promise<string> {
    const k = this.signingKey()
    const id = `{${crypto.randomUUID()}}`
    // The device endpoint intermittently answers 400 for fresh keys; retry a few times.
    let lastErr: unknown
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const { json } = await this.signedPost<XToken>('https://device.auth.xboxlive.com/device/authenticate', {
          Properties: {
            AuthMethod: 'ProofOfPossession',
            Id: id,
            DeviceType: 'Android',
            SerialNumber: id,
            Version: '15.0',
            ProofKey: { use: 'sig', alg: 'ES256', kty: 'EC', crv: 'P-256', x: k.publicJwk.x, y: k.publicJwk.y }
          },
          RelyingParty: 'http://auth.xboxlive.com',
          TokenType: 'JWT'
        })
        return json.Token
      } catch (e) {
        lastErr = e
        if (!(e instanceof HttpError) || e.status !== 400) break
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)))
      }
    }
    throw lastErr
  }

  private async sisuAuthorize(accessToken: string, deviceToken: string, sessionId?: string): Promise<SisuToken> {
    const k = this.signingKey()
    const { json } = await this.signedPost<SisuToken>('https://sisu.xboxlive.com/authorize', {
      AccessToken: `t=${accessToken}`,
      AppId: XAL_APP.AppId,
      DeviceToken: deviceToken,
      Sandbox: 'RETAIL',
      SiteName: 'user.auth.xboxlive.com',
      UseModernGamertag: true,
      ProofKey: { use: 'sig', alg: 'ES256', kty: 'EC', crv: 'P-256', x: k.publicJwk.x, y: k.publicJwk.y },
      ...(sessionId ? { SessionId: sessionId } : {})
    })
    return json
  }

  async signInBrowser(parent?: BrowserWindow | null): Promise<AccountInfo> {
    this.loaded = true
    this.key = generateSigningKey()
    const deviceToken = await this.deviceToken()
    const pkce = pkcePair()
    const state = crypto.randomBytes(32).toString('base64url')
    const { json: auth, headers } = await this.signedPost<{ MsaOauthRedirect: string }>('https://sisu.xboxlive.com/authenticate', {
      AppId: XAL_APP.AppId,
      TitleId: XAL_APP.TitleId,
      RedirectUri: XAL_APP.RedirectUri,
      DeviceToken: deviceToken,
      Sandbox: 'RETAIL',
      TokenType: 'code',
      Offers: ['service::user.auth.xboxlive.com::MBI_SSL'],
      Query: { display: 'android_phone', code_challenge: pkce.challenge, code_challenge_method: 'S256', state }
    })
    const sessionId = headers.get('x-sessionid') ?? undefined
    const redirect = await this.openSignInWindow(auth.MsaOauthRedirect, parent)
    const url = new URL(redirect)
    const err = url.searchParams.get('error')
    if (err) throw new AuthError('denied', url.searchParams.get('error_description') ?? 'Sign-in was cancelled.')
    if (url.searchParams.get('state') !== state) throw new AuthError('state', 'Sign-in response did not match the request. Please try again.')
    const code = url.searchParams.get('code')
    if (!code) throw new AuthError('denied', 'Sign-in did not return an authorization code.')

    const tok = await request<{ access_token: string; refresh_token: string; expires_in: number }>('https://login.live.com/oauth20_token.srf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: XAL_APP.AppId,
        code,
        code_verifier: pkce.verifier,
        grant_type: 'authorization_code',
        redirect_uri: XAL_APP.RedirectUri,
        scope: 'service::user.auth.xboxlive.com::MBI_SSL'
      }).toString()
    })
    const sisu = await this.sisuAuthorize(tok.json.access_token, deviceToken, sessionId)
    const claims = sisu.AuthorizationToken.DisplayClaims?.xui?.[0] ?? {}
    this.creds = {
      version: 1,
      method: 'xal',
      jwk: exportSigningKey(this.signingKey()),
      user: { access_token: tok.json.access_token, refresh_token: tok.json.refresh_token, expires_at: Date.now() + tok.json.expires_in * 1000 },
      sisu,
      gamertag: claims.gtg,
      xuid: claims.xid
    }
    this.webToken = null
    this.gssv = null
    this.persist()
    log.info('Signed in (SISU flow)')
    this.emit({ type: 'status', account: this.account() })
    return this.account()
  }

  /** Opens Microsoft's sign-in page in an isolated window and resolves with the final redirect URL. */
  private openSignInWindow(url: string, parent?: BrowserWindow | null): Promise<string> {
    return new Promise((resolve, reject) => {
      const win = new BrowserWindow({
        width: 520,
        height: 720,
        parent: parent ?? undefined,
        modal: !!parent,
        title: 'Sign in with Microsoft',
        backgroundColor: '#ffffff',
        autoHideMenuBar: true,
        webPreferences: { partition: 'nexus-auth', sandbox: true, contextIsolation: true, nodeIntegration: false }
      })
      this.authWindow = win
      let done = false
      const finish = (u: string | null, error?: Error) => {
        if (done) return
        done = true
        this.authWindow = null
        if (!win.isDestroyed()) win.close()
        if (u) resolve(u)
        else reject(error ?? new AuthError('cancelled', 'Sign-in window was closed.'))
      }
      const intercept = (e: { preventDefault: () => void }, target: string) => {
        if (target.toLowerCase().startsWith(XAL_APP.RedirectUri.toLowerCase())) {
          e.preventDefault()
          finish(target)
        }
      }
      win.webContents.on('will-redirect', (e, u) => intercept(e, u))
      win.webContents.on('will-navigate', (e, u) => intercept(e, u))
      win.webContents.on('did-fail-load', (_e, _c, _d, u) => {
        if (u.toLowerCase().startsWith(XAL_APP.RedirectUri.toLowerCase())) finish(u)
      })
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      win.on('closed', () => finish(null))
      // Only Microsoft login domains may be loaded in the sign-in window.
      if (!/^https:\/\/([a-z0-9-]+\.)*(live|microsoft|microsoftonline|xboxlive)\.com\//i.test(url)) {
        finish(null, new AuthError('redirect', 'Unexpected sign-in address returned by Xbox Live.'))
        return
      }
      void win.loadURL(url)
    })
  }

  // ------------------------------------------------------------------------------------------
  // Flow 2: OAuth device code ("enter a code at microsoft.com/link")
  // ------------------------------------------------------------------------------------------

  async signInDeviceCode(): Promise<AccountInfo> {
    this.loaded = true
    this.deviceCodeAbort?.abort()
    const abort = new AbortController()
    this.deviceCodeAbort = abort
    const dc = await request<{ user_code: string; device_code: string; verification_uri: string; expires_in: number; interval: number }>(
      'https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: MSAL_CLIENT_ID, scope: MSAL_SCOPE }).toString()
      }
    )
    this.emit({ type: 'device-code', deviceCode: { userCode: dc.json.user_code, verificationUri: dc.json.verification_uri, expiresInSec: dc.json.expires_in } })
    let intervalMs = Math.max(this.minPollIntervalMs, (dc.json.interval || 5) * 1000)
    const deadline = Date.now() + dc.json.expires_in * 1000
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, intervalMs))
      if (abort.signal.aborted) throw new AuthError('cancelled', 'Sign-in was cancelled.')
      try {
        const tok = await request<{ access_token: string; refresh_token: string; expires_in: number }>(
          'https://login.microsoftonline.com/consumers/oauth2/v2.0/token',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
              client_id: MSAL_CLIENT_ID,
              device_code: dc.json.device_code
            }).toString()
          }
        )
        this.creds = {
          version: 1,
          method: 'device-code',
          user: { access_token: tok.json.access_token, refresh_token: tok.json.refresh_token, expires_at: Date.now() + tok.json.expires_in * 1000 }
        }
        this.webToken = null
        this.gssv = null
        const web = await this.getWebToken()
        const claims = web.DisplayClaims?.xui?.[0] ?? {}
        this.creds.gamertag = claims.gtg
        this.creds.xuid = claims.xid
        this.persist()
        log.info('Signed in (device code flow)')
        this.emit({ type: 'status', account: this.account() })
        return this.account()
      } catch (e) {
        if (e instanceof HttpError && e.status === 400) {
          const err = (() => {
            try {
              return (JSON.parse(e.body) as { error?: string }).error
            } catch {
              return undefined
            }
          })()
          if (err === 'authorization_pending') continue
          if (err === 'slow_down') {
            intervalMs += 5000
            continue
          }
          if (err === 'authorization_declined') throw new AuthError('denied', 'Sign-in was declined.')
          if (err === 'expired_token') break
        }
        throw e
      }
    }
    throw new AuthError('expired', 'The sign-in code expired. Please try again.')
  }

  cancelSignIn(): void {
    this.deviceCodeAbort?.abort()
    if (this.authWindow && !this.authWindow.isDestroyed()) this.authWindow.close()
  }

  // ------------------------------------------------------------------------------------------
  // Token refresh and service tokens
  // ------------------------------------------------------------------------------------------

  private requireCreds(): Credentials {
    this.ensureLoaded()
    if (!this.creds) throw new AuthError('signed-out', 'Please sign in with your Microsoft account.')
    return this.creds
  }

  /** Refreshes the Microsoft user token (and SISU token for the xal flow). Single-flight. */
  private refresh(): Promise<void> {
    if (this.refreshing) return this.refreshing
    this.refreshing = (async () => {
      const c = this.requireCreds()
      try {
        if (c.method === 'xal') {
          const tok = await request<{ access_token: string; refresh_token: string; expires_in: number }>('https://login.live.com/oauth20_token.srf', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              client_id: XAL_APP.AppId,
              grant_type: 'refresh_token',
              refresh_token: c.user.refresh_token,
              scope: 'service::user.auth.xboxlive.com::MBI_SSL'
            }).toString()
          })
          c.user = { access_token: tok.json.access_token, refresh_token: tok.json.refresh_token ?? c.user.refresh_token, expires_at: Date.now() + tok.json.expires_in * 1000 }
          const deviceToken = await this.deviceToken()
          c.sisu = await this.sisuAuthorize(c.user.access_token, deviceToken)
        } else {
          const tok = await request<{ access_token: string; refresh_token: string; expires_in: number }>(
            'https://login.microsoftonline.com/consumers/oauth2/v2.0/token',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({ client_id: MSAL_CLIENT_ID, grant_type: 'refresh_token', refresh_token: c.user.refresh_token, scope: MSAL_SCOPE }).toString()
            }
          )
          c.user = { access_token: tok.json.access_token, refresh_token: tok.json.refresh_token ?? c.user.refresh_token, expires_at: Date.now() + tok.json.expires_in * 1000 }
        }
        // Xbox Live (XSTS) tokens stay valid until they expire whatever happens to the Microsoft
        // user token, so a refresh keeps them: dropping them cost a second sign-in round trip on the
        // first launch of the day. A service that rejects one still gets a new one (invalidateWebToken).
        if (this.webToken && secondsLeft(this.webToken.NotAfter) < 600) {
          this.webToken = null
          c.web = undefined
        }
        if (this.gssvXsts && secondsLeft(this.gssvXsts.NotAfter) < 600) this.gssvXsts = null
        this.persist()
        log.info('Tokens refreshed')
      } catch (e) {
        if (e instanceof HttpError && (e.status === 400 || e.status === 401)) {
          log.warn('Refresh token rejected; user must sign in again')
          this.signOut()
          throw new AuthError('expired', 'Your Microsoft sign-in has expired. Please sign in again.')
        }
        throw e
      }
    })().finally(() => {
      this.refreshing = null
    })
    return this.refreshing
  }

  private async ensureFresh(): Promise<Credentials> {
    const c = this.requireCreds()
    const sisuOk = c.method !== 'xal' || (c.sisu && Math.min(secondsLeft(c.sisu.UserToken.NotAfter), secondsLeft(c.sisu.AuthorizationToken.NotAfter)) > 120)
    if (c.user.expires_at - Date.now() < 120_000 || !sisuOk) await this.refresh()
    return this.requireCreds()
  }

  /** XASU user token for the device-code flow. */
  private async xasuToken(accessToken: string): Promise<string> {
    const res = await request<XToken>('https://user.auth.xboxlive.com/user/authenticate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-xbl-contract-version': '1' },
      body: JSON.stringify({
        Properties: { AuthMethod: 'RPS', RpsTicket: `d=${accessToken}`, SiteName: 'user.auth.xboxlive.com' },
        RelyingParty: 'http://auth.xboxlive.com',
        TokenType: 'JWT'
      })
    })
    return res.json.Token
  }

  private async xsts(relyingParty: string): Promise<XToken> {
    const c = await this.ensureFresh()
    try {
      if (c.method === 'xal' && c.sisu) {
        const { json } = await this.signedPost<XToken>('https://xsts.auth.xboxlive.com/xsts/authorize', {
          Properties: { SandboxId: 'RETAIL', UserTokens: [c.sisu.UserToken.Token] },
          RelyingParty: relyingParty,
          TokenType: 'JWT'
        })
        return json
      }
      const userToken = await this.xasuToken(c.user.access_token)
      const res = await request<XToken>('https://xsts.auth.xboxlive.com/xsts/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-xbl-contract-version': '1' },
        body: JSON.stringify({ Properties: { SandboxId: 'RETAIL', UserTokens: [userToken] }, RelyingParty: relyingParty, TokenType: 'JWT' })
      })
      return res.json
    } catch (e) {
      throw xstsError(e)
    }
  }

  /** XSTS token for http://xboxlive.com (console list, power commands, profile). */
  async getWebToken(): Promise<XToken> {
    this.ensureLoaded()
    if (this.webToken && secondsLeft(this.webToken.NotAfter) > 120) return this.webToken
    // Single-flight: everything that starts at once shares one request.
    const owner = this.creds
    this.webInflight ??= this.xsts('http://xboxlive.com')
      .then((t) => {
        // Signed out (or into another account) meanwhile: hand the token back, keep nothing.
        if (!owner || this.creds !== owner) return t
        this.webToken = t
        owner.web = t
        this.persist()
        return t
      })
      .finally(() => {
        this.webInflight = null
      })
    return this.webInflight
  }

  async webAuthorizationHeader(): Promise<string> {
    const t = await this.getWebToken()
    const uhs = t.DisplayClaims?.xui?.[0]?.uhs ?? ''
    return `XBL3.0 x=${uhs};${t.Token}`
  }

  /** Streaming (gssv) token for the xHome offering, with its region list. */
  async getGssvToken(force = false): Promise<GssvToken> {
    this.ensureLoaded()
    if (!force && this.gssv && this.gssv.expiresAt - Date.now() > 120_000) return this.gssv
    if (!force && this.gssvInflight) return this.gssvInflight
    const p = this.fetchGssvToken(force).finally(() => {
      if (this.gssvInflight === p) this.gssvInflight = null
    })
    this.gssvInflight = p
    return p
  }

  private async fetchGssvToken(force: boolean): Promise<GssvToken> {
    if (force || !this.gssvXsts || secondsLeft(this.gssvXsts.NotAfter) < 120) this.gssvXsts = await this.xsts('http://gssv.xboxlive.com/')
    const res = await request<{
      gsToken: string
      durationInSeconds: number
      market?: string
      offeringSettings: { regions: GssvRegion[] }
    }>('https://xhome.gssv-play-prod.xboxlive.com/v2/login/user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store, must-revalidate, no-cache', 'x-gssv-client': 'XboxComBrowser' },
      body: JSON.stringify({ token: this.gssvXsts.Token, offeringId: 'xhome' })
    })
    this.gssv = {
      gsToken: res.json.gsToken,
      regions: res.json.offeringSettings?.regions ?? [],
      expiresAt: Date.now() + (res.json.durationInSeconds ?? 3600) * 1000,
      market: res.json.market
    }
    log.info(`Streaming token acquired (${this.gssv.regions.length} region(s))`)
    if (this.creds) {
      this.creds.gssv = this.gssv
      this.persist()
    }
    return this.gssv
  }

  /** Console transfer token, required only if a session reports the ReadyToConnect state. */
  async getTransferToken(): Promise<string> {
    const c = await this.ensureFresh()
    const res = await request<{ access_token: string }>('https://login.live.com/oauth20_token.srf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: c.method === 'xal' ? XAL_APP.AppId : MSAL_CLIENT_ID,
        grant_type: 'refresh_token',
        refresh_token: c.user.refresh_token,
        scope: 'service::http://Passport.NET/purpose::PURPOSE_XBOX_CLOUD_CONSOLE_TRANSFER_TOKEN'
      }).toString()
    })
    return res.json.access_token
  }

  /** Forgets the web token (memory and saved copy). Returns false if there was none to forget. */
  invalidateWebToken(): boolean {
    const had = !!this.webToken
    this.webToken = null
    if (this.creds?.web) {
      this.creds.web = undefined
      this.persist()
    }
    return had
  }

  invalidateStreamingToken(): void {
    this.gssv = null
    if (this.creds?.gssv) {
      this.creds.gssv = undefined
      this.persist()
    }
  }
}

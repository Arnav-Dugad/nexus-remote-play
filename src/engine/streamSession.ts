import type {
  AdaptiveDecision,
  AudioSettings,
  KbmLayout,
  ControllerSettings,
  NetworkSettings,
  ProvisionState,
  RemoteIceCandidate,
  SdpAnswer,
  SessionHandle,
  SessionRecord,
  StartSessionOptions,
  StreamProfileSettings,
  StreamStatsSnapshot,
  UserFacingError
} from '../shared/types'
import { AdaptiveEngine } from './adaptive/adaptiveEngine'
import { AudioController } from './audio/audioController'
import { InputManager, type ConnectedPad } from './input/inputManager'
import { processRemoteCandidates, serializeLocalCandidates } from './protocol/ice'
import { decodeServerInput, encodeClientMetadata, encodeInputReport, type FrameMetadata, type GamepadState } from './protocol/inputPacket'
import { clientConfiguration, control, handshake, parseChannelMessage, transactionComplete, type ChannelMessage } from './protocol/messages'
import { enableOpusStereo, h264ProfileLevels, negotiatedVideoCodec, orderVideoCodecs, raiseH264ReceiveLevel, setMediaBitrate } from './protocol/sdp'
import { VideoRenderer } from './render/renderer'
import { Rolling } from './stats/rolling'
import { stabilityScore, StatsCollector, type StatEntry } from './stats/statsCollector'

/** Signaling is injected so the engine stays independent of Electron (e.g. for a future Android shell). */
export interface SignalingTransport {
  start(opts: StartSessionOptions): Promise<SessionHandle>
  waitProvisioned(sessionId: string): Promise<ProvisionState>
  exchangeSdp(sessionId: string, sdp: string): Promise<SdpAnswer>
  exchangeIce(sessionId: string, candidates: RemoteIceCandidate[]): Promise<RemoteIceCandidate[]>
  keepalive(sessionId: string): Promise<void>
  stop(sessionId: string): Promise<void>
}

export class TransportError extends Error {
  constructor(
    public code: string,
    message: string,
    public status?: number
  ) {
    super(message)
    this.name = 'TransportError'
  }
}

export type SessionState = 'idle' | 'starting' | 'provisioning' | 'negotiating' | 'connecting' | 'streaming' | 'reconnecting' | 'ended' | 'failed'

export interface StreamSessionOptions {
  transport: SignalingTransport
  log: (level: 'debug' | 'info' | 'warn' | 'error', message: string) => void
  serverId: string
  consoleName: string
  profileId: string
  locale: string
  profile: StreamProfileSettings
  controller: ControllerSettings
  audio: AudioSettings
  network: NetworkSettings
  autoReconnect: boolean
  maxReconnectAttempts: number
  connectionType: 'wifi' | 'ethernet' | 'unknown'
  displayHz: number
  /** Advertise H.264 level 4.2 for receiving (see raiseH264ReceiveLevel). */
  h264Level42?: boolean
}

export interface SessionEvents {
  state: { state: SessionState; detail?: string; attempt?: number }
  stats: StreamStatsSnapshot
  decision: AdaptiveDecision
  error: UserFacingError
  pads: ConnectedPad[]
  title: { titleId?: string; name?: string }
  dialog: { id: string; title: string; text: string; buttons: string[] }
  negotiated: { codec: string; resolutionTier: string }
  kbm: { active: boolean; captured: boolean }
  kbmLayout: KbmLayout
  warning: string
}

type Listener<K extends keyof SessionEvents> = (v: SessionEvents[K]) => void

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class StreamSession {
  state: SessionState = 'idle'
  readonly renderer: VideoRenderer
  readonly audio: AudioController
  readonly input: InputManager
  private listeners = new Map<keyof SessionEvents, Set<Listener<never>>>()
  private pc: RTCPeerConnection | null = null
  private ch: Partial<Record<'input' | 'chat' | 'control' | 'message', RTCDataChannel>> = {}
  private handle: SessionHandle | null = null
  private videoReceiver: RTCRtpReceiver | null = null
  private seq = 0
  private metaQueue: FrameMetadata[] = []
  private keepaliveTimer: ReturnType<typeof setInterval> | null = null
  private statsTimer: ReturnType<typeof setInterval> | null = null
  private disconnectTimer: ReturnType<typeof setTimeout> | null = null
  private collector = new StatsCollector()
  private adaptive: AdaptiveEngine
  private attempts = 0
  private stopping = false
  private generation = 0
  private firstFrame = false
  private lastFramesDecoded = -1
  private stallSamples = 0
  private lastKeyframeReq = 0
  private enhancementLevel: 0 | 1 | 2
  private negotiatedCodec = '—'
  private lastSnapshot: StreamStatsSnapshot | null = null
  private startedAt = 0
  private endReason = 'user'
  private agg = { rtt: new Rolling(7200), jitter: new Rolling(7200), kbps: new Rolling(7200), dropped: 0, decoded: 0, lost: 0, recv: 0, freezes: 0, timeline: [] as SessionRecord['timeline'] }
  private lossAcc = { lost: 0, recv: 0 }
  private serverDims = { width: 0, height: 0 }
  private resolutionSeconds = new Map<string, number>()
  private suspendedWhileStreaming = false
  private levelOverride = true
  private negotiation: { offeredLevels: string[]; answerFmtp: string; levelOverride: boolean } | undefined

  constructor(
    container: HTMLElement,
    private opts: StreamSessionOptions
  ) {
    this.renderer = new VideoRenderer(container, opts.profile)
    this.audio = new AudioController(opts.audio)
    this.audio.onWarning = (m) => this.emit('warning', m)
    this.renderer.onGpuError = (m) => this.emit('warning', m)
    this.input = new InputManager(opts.controller, {
      onStates: (s) => this.sendInput(s),
      onPadsChanged: (pads) => this.onPadsChanged(pads)
    })
    this.input.onKbmChange = (k) => this.emit('kbm', k)
    this.input.onLayoutChange = (l) => this.emit('kbmLayout', l)
    this.input.onPointerLockError = (m) => this.emit('warning', `Mouse capture was blocked by the system (${m}). Click the stream again to retry.`)
    this.enhancementLevel = opts.profile.renderMode === 'enhanced' ? 2 : 0
    this.adaptive = new AdaptiveEngine({
      adaptiveJitter: opts.profile.adaptiveJitter,
      baseJitterTargetMs: opts.profile.jitterBufferTargetMs,
      jitterCeilingMs: opts.profile.jitterBufferCeilingMs,
      conservative: opts.profile.conservativeAdaptation,
      autoKeyframe: opts.profile.autoKeyframeRecovery,
      enhanced: opts.profile.renderMode === 'enhanced',
      connectionType: opts.connectionType,
      displayHz: opts.displayHz,
      resolution: opts.profile.resolution
    })
    this.renderer.onFrame = (f) => {
      if (!this.firstFrame && this.state === 'connecting') {
        this.firstFrame = true
        this.setState('streaming')
        this.attempts = 0
      }
      if (f.rtpTimestamp !== undefined && f.receiveTime) {
        this.metaQueue.push({
          serverDataKey: f.rtpTimestamp,
          firstFramePacketArrivalTimeMs: f.receiveTime,
          frameSubmittedTimeMs: f.receiveTime,
          frameDecodedTimeMs: f.receiveTime + (f.processingDuration ?? 0) * 1000,
          frameRenderedTimeMs: f.expectedDisplayTime
        })
        if (this.metaQueue.length >= 8) this.flushMetadata()
      }
    }
  }

  // ----- events -----

  on<K extends keyof SessionEvents>(k: K, l: Listener<K>): () => void {
    let set = this.listeners.get(k)
    if (!set) this.listeners.set(k, (set = new Set()))
    set.add(l as Listener<never>)
    return () => set!.delete(l as Listener<never>)
  }

  private emit<K extends keyof SessionEvents>(k: K, v: SessionEvents[K]): void {
    for (const l of this.listeners.get(k) ?? []) (l as Listener<K>)(v)
  }

  private setState(state: SessionState, detail?: string): void {
    this.state = state
    this.opts.log('info', `state -> ${state}${detail ? ` (${detail})` : ''}`)
    this.emit('state', { state, detail, attempt: this.attempts })
  }

  // ----- lifecycle -----

  async start(): Promise<void> {
    this.stopping = false
    this.startedAt = Date.now()
    await this.renderer.configure(this.drawn(this.opts.profile))
    this.input.start()
    await this.connect()
  }

  private async connect(): Promise<void> {
    const gen = ++this.generation
    const alive = () => gen === this.generation && !this.stopping
    this.firstFrame = false
    try {
      this.setState(this.attempts > 0 ? 'reconnecting' : 'starting', this.attempts > 0 ? `Trying again (attempt ${this.attempts} of ${this.opts.maxReconnectAttempts})` : undefined)
      this.handle = await this.opts.transport.start({ serverId: this.opts.serverId, resolution: this.opts.profile.resolution, locale: this.opts.locale })
      if (!alive()) return
      this.setState('provisioning')
      await this.opts.transport.waitProvisioned(this.handle.sessionId)
      if (!alive()) return
      this.setState('negotiating')
      await this.negotiate(alive)
      if (!alive()) return
      this.setState('connecting')
      await this.waitConnected(20000)
      if (!alive()) return
      this.keepaliveTimer = setInterval(() => void this.keepalive(), 30000)
      this.statsTimer = setInterval(() => void this.sampleStats(), 1000)
      // If the first frame has not arrived shortly after connecting, ask for a keyframe.
      setTimeout(() => {
        if (alive() && !this.firstFrame) this.requestKeyframe()
      }, 2500)
      setTimeout(() => {
        if (alive() && !this.firstFrame && this.state === 'connecting') void this.connectionLost('no-video')
      }, 15000)
    } catch (e) {
      if (!alive()) return
      this.opts.log('warn', `connect failed: ${(e as Error).message}`)
      // If the console refused the raised-level offer, retry once with the stock offer.
      if (this.state === 'negotiating' && this.levelOverride && this.opts.h264Level42 !== false && !(e instanceof TransportError && e.code.startsWith('auth.'))) {
        this.levelOverride = false
        this.opts.log('warn', 'retrying negotiation without the raised H.264 level')
        const old = this.handle
        this.teardownPeer()
        if (old) void this.opts.transport.stop(old.sessionId).catch(() => undefined)
        this.handle = null
        await this.connect()
        return
      }
      await this.connectionLost('connect-failed', e as Error)
    }
  }

  private async negotiate(alive: () => boolean): Promise<void> {
    const n = this.opts.network
    const pc = new RTCPeerConnection({
      iceServers: n.iceServers.length ? n.iceServers : [],
      iceTransportPolicy: n.forceRelay ? 'relay' : 'all',
      bundlePolicy: 'max-bundle'
    })
    this.pc = pc
    const audioTx = pc.addTransceiver('audio', { direction: 'sendrecv' })
    const videoTx = pc.addTransceiver('video', { direction: 'recvonly' })
    this.audio.setSender(audioTx.sender)
    try {
      const caps = RTCRtpReceiver.getCapabilities('video')?.codecs ?? []
      const ordered = orderVideoCodecs(caps, this.opts.profile.codec)
      if (ordered.length) videoTx.setCodecPreferences(ordered)
    } catch (e) {
      this.opts.log('warn', `codec preference not applied: ${(e as Error).message}`)
    }

    const mk = (label: 'input' | 'chat' | 'control' | 'message', init: RTCDataChannelInit) => {
      const dc = pc.createDataChannel(label, init)
      dc.binaryType = 'arraybuffer'
      this.ch[label] = dc
      return dc
    }
    const input = mk('input', { ordered: true, protocol: '1.0' })
    mk('chat', { protocol: 'chatV1' })
    mk('control', { protocol: 'controlV1' })
    const message = mk('message', { protocol: 'messageV1' })
    message.onopen = () => message.send(handshake())
    message.onmessage = (e) => this.onMessage(parseChannelMessage(e.data))
    message.onclose = () => {
      if (this.state === 'streaming' && !this.stopping) void this.connectionLost('channel-closed')
    }
    input.onmessage = (e) => this.onInputMessage(e.data as ArrayBuffer)

    pc.ontrack = (e) => {
      if (e.track.kind === 'video') {
        this.videoReceiver = e.receiver
        this.applyJitterTarget(this.opts.profile.jitterBufferTargetMs)
        this.renderer.setStream(e.streams[0] ?? new MediaStream([e.track]))
      } else if (e.track.kind === 'audio') {
        this.audio.setStream(e.streams[0] ?? new MediaStream([e.track]))
      }
    }
    pc.onconnectionstatechange = () => this.onPcState()

    const candidates: RTCIceCandidate[] = []
    const gathered = new Promise<void>((resolve) => {
      const t = setTimeout(resolve, 2500)
      pc.onicecandidate = (e) => {
        if (e.candidate) candidates.push(e.candidate)
        else {
          clearTimeout(t)
          resolve()
        }
      }
    })

    const offer = await pc.createOffer()
    let sdp = enableOpusStereo(offer.sdp ?? '')
    if (this.opts.profile.maxBitrateKbps > 0) sdp = setMediaBitrate(sdp, 'video', this.opts.profile.maxBitrateKbps)
    const override = this.levelOverride && this.opts.h264Level42 !== false
    if (override) {
      const raised = raiseH264ReceiveLevel(sdp)
      try {
        await pc.setLocalDescription({ type: 'offer', sdp: raised })
        sdp = raised
      } catch (e) {
        this.opts.log('warn', `raised H.264 level rejected locally, using stock offer: ${(e as Error).message}`)
        await pc.setLocalDescription({ type: 'offer', sdp })
      }
    } else {
      await pc.setLocalDescription({ type: 'offer', sdp })
    }
    const offeredLevels = h264ProfileLevels(sdp)
    this.opts.log('info', `offered H.264 profile-levels: ${offeredLevels.join(', ') || 'none'}`)
    const answer = await this.opts.transport.exchangeSdp(this.handle!.sessionId, sdp)
    if (!alive()) return
    await pc.setRemoteDescription({ type: 'answer', sdp: answer.sdp })
    this.negotiatedCodec = negotiatedVideoCodec(answer.sdp)
    const vPt = /m=video \d+ [A-Z/]+ (\d+)/.exec(answer.sdp)?.[1]
    const answerFmtp = vPt ? new RegExp(`a=fmtp:${vPt} ([^\\r\\n]+)`).exec(answer.sdp)?.[1] ?? '' : ''
    this.negotiation = { offeredLevels, answerFmtp, levelOverride: sdp.includes('profile-level-id') && override }
    this.opts.log('info', `answer video fmtp: ${answerFmtp || 'none'}`)
    this.emit('negotiated', { codec: this.negotiatedCodec, resolutionTier: this.opts.profile.resolution })
    this.opts.log('info', `negotiated video codec: ${this.negotiatedCodec}`)

    await gathered
    const remote = await this.opts.transport.exchangeIce(this.handle!.sessionId, serializeLocalCandidates(candidates))
    if (!alive()) return
    const processed = processRemoteCandidates(remote, n.preferIPv6)
    this.opts.log('info', `ICE: ${candidates.length} local, ${processed.length} remote candidates`)
    for (const c of processed) await pc.addIceCandidate(c).catch((e) => this.opts.log('debug', `candidate rejected: ${(e as Error).message}`))
  }

  private waitConnected(timeoutMs: number): Promise<void> {
    const pc = this.pc!
    if (pc.connectionState === 'connected') return Promise.resolve()
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        cleanup()
        reject(new Error('The connection to the console timed out. A firewall or strict NAT may be blocking UDP.'))
      }, timeoutMs)
      const check = () => {
        if (pc.connectionState === 'connected') {
          cleanup()
          resolve()
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanup()
          reject(new Error('Could not establish a network path to the console (ICE failed).'))
        }
      }
      const cleanup = () => {
        clearTimeout(t)
        pc.removeEventListener('connectionstatechange', check)
      }
      pc.addEventListener('connectionstatechange', check)
    })
  }

  private onPcState(): void {
    const s = this.pc?.connectionState
    if (!s || this.stopping) return
    if (s === 'connected' && this.disconnectTimer) {
      clearTimeout(this.disconnectTimer)
      this.disconnectTimer = null
      this.opts.log('info', 'connection restored')
    } else if (s === 'disconnected' && this.state === 'streaming' && !this.disconnectTimer) {
      // ICE may recover on its own (brief Wi-Fi drop); give it a few seconds first.
      this.input.sendNeutral()
      this.disconnectTimer = setTimeout(() => {
        this.disconnectTimer = null
        if (this.pc?.connectionState !== 'connected') void this.connectionLost('network-interrupted')
      }, 5000)
    } else if (s === 'failed' && (this.state === 'streaming' || this.state === 'connecting')) {
      void this.connectionLost('ice-failed')
    }
  }

  private async connectionLost(reason: string, err?: Error): Promise<void> {
    if (this.stopping) return
    this.generation++
    this.input.sendNeutral()
    const old = this.handle
    this.teardownPeer()
    if (old) void this.opts.transport.stop(old.sessionId).catch(() => undefined)
    this.handle = null
    const fatal = err instanceof TransportError && (err.code.startsWith('auth.') || err.code.startsWith('session.'))
    if (this.opts.autoReconnect && !fatal && this.attempts < this.opts.maxReconnectAttempts) {
      this.attempts++
      const delay = Math.min(15000, 1000 * 2 ** (this.attempts - 1))
      this.setState('reconnecting', `${reconnectReason(reason)}. Trying again in ${Math.round(delay / 1000)} s (attempt ${this.attempts} of ${this.opts.maxReconnectAttempts})`)
      await wait(delay)
      if (!this.stopping) await this.connect()
      return
    }
    this.endReason = reason
    this.emit('error', this.describeFailure(reason, err))
    this.setState('failed', reason)
    this.finish()
  }

  private describeFailure(reason: string, err?: Error): UserFacingError {
    if (err instanceof TransportError) {
      const actions = err.code.startsWith('auth.')
        ? ['Sign out and sign in again from Settings > Account.']
        : ['Make sure the console is on or in Sleep mode.', 'Check Settings > Devices & connections > Remote features on the console.']
      return { code: err.code, title: 'Could not start Remote Play', message: err.message, actions }
    }
    const map: Record<string, UserFacingError> = {
      'ice-failed': {
        code: 'net.ice',
        title: 'Connection to the console failed',
        message: 'A direct network path to your Xbox could not be established.',
        actions: ['Check that UDP is not blocked by a firewall.', 'On the console, run Settings > General > Network settings > Test network connection.', 'If both networks use strict NAT, configure a TURN relay in Settings > Network.']
      },
      'network-interrupted': {
        code: 'net.lost',
        title: 'Connection lost',
        message: 'The stream stopped receiving data from the console.',
        actions: ['Check your internet connection.', 'Reconnect when the network is stable.']
      },
      'no-video': {
        code: 'video.none',
        title: 'No video received',
        message: 'The console connected but no video arrived.',
        actions: ['Try again.', 'Switch the codec preference to Automatic in Settings > Streaming.']
      }
    }
    return (
      map[reason] ?? {
        code: `session.${reason}`,
        title: 'Remote Play ended',
        message: err?.message ?? 'The session could not continue.',
        actions: ['Try connecting again.']
      }
    )
  }

  private teardownPeer(): void {
    if (this.keepaliveTimer) clearInterval(this.keepaliveTimer)
    if (this.statsTimer) clearInterval(this.statsTimer)
    if (this.disconnectTimer) clearTimeout(this.disconnectTimer)
    this.keepaliveTimer = this.statsTimer = this.disconnectTimer = null
    for (const dc of Object.values(this.ch)) {
      if (dc) {
        dc.onclose = null
        dc.onmessage = null
        try {
          dc.close()
        } catch {
          /* ignore */
        }
      }
    }
    this.ch = {}
    if (this.pc) {
      this.pc.onconnectionstatechange = null
      this.pc.ontrack = null
      this.pc.close()
    }
    this.pc = null
    this.videoReceiver = null
    this.collector.reset()
    this.metaQueue = []
  }

  async stop(reason = 'user'): Promise<void> {
    if (this.stopping) return
    this.stopping = true
    this.generation++
    this.endReason = reason
    this.input.sendNeutral()
    await wait(30) // let the neutral report leave the data channel
    const h = this.handle
    this.teardownPeer()
    this.handle = null
    if (h) await this.opts.transport.stop(h.sessionId).catch(() => undefined)
    this.setState('ended', reason)
    this.finish()
  }

  private finished = false
  private finish(): void {
    if (this.finished) return
    this.finished = true
    this.stopping = true
    this.input.stop()
  }

  /** Releases DOM resources. Call after stop(). */
  destroy(): void {
    this.finish()
    this.teardownPeer()
    this.renderer.destroy()
    this.audio.destroy()
  }

  /** Windows sleep/resume: end cleanly on suspend, reconnect on resume when it was streaming. */
  async handlePowerEvent(e: 'suspend' | 'resume' | 'lock-screen' | 'unlock-screen'): Promise<void> {
    if (e === 'suspend' && (this.state === 'streaming' || this.state === 'connecting')) {
      this.suspendedWhileStreaming = true
      this.generation++
      this.input.sendNeutral()
      const h = this.handle
      this.teardownPeer()
      this.handle = null
      if (h) void this.opts.transport.stop(h.sessionId).catch(() => undefined)
      this.setState('reconnecting', 'system sleeping')
    } else if (e === 'resume' && this.suspendedWhileStreaming && !this.stopping) {
      this.suspendedWhileStreaming = false
      this.attempts = 1
      await wait(3000) // network adapters need a moment after resume
      if (!this.stopping) await this.connect()
    }
  }

  // ----- channels -----

  private onMessage(m: ChannelMessage | null): void {
    if (!m) return
    if (m.type === 'HandshakeAck') {
      this.onHandshake()
      return
    }
    if (m.type !== 'Message' && m.type !== 'TransactionStart') return
    const target = m.target ?? ''
    if (target.endsWith('/serverInitiatedDisconnect')) {
      if (m.id) this.ch.message?.send(transactionComplete(m.id, ''))
      this.opts.log('info', 'console ended the session')
      void this.stop('console-ended')
    } else if (target.endsWith('/titleinfo')) {
      try {
        const info = JSON.parse(m.content ?? '{}') as { titleid?: string; titleId?: string; name?: string }
        this.emit('title', { titleId: info.titleId ?? info.titleid, name: info.name })
      } catch {
        /* ignore */
      }
    } else if (target.includes('ShowMessageDialog') && m.id) {
      try {
        const c = JSON.parse(m.content ?? '{}') as { TitleText?: string; ContentText?: string; CommandLabel1?: string; CommandLabel2?: string }
        this.emit('dialog', { id: m.id, title: c.TitleText ?? 'Console message', text: c.ContentText ?? '', buttons: [c.CommandLabel1 ?? 'OK', ...(c.CommandLabel2 ? [c.CommandLabel2] : [])] })
      } catch {
        this.ch.message?.send(transactionComplete(m.id, { Result: 0 }))
      }
    } else if (!target.startsWith('/streaming/touchcontrols')) {
      // Touch layouts are irrelevant to a controller/keyboard client and are ignored silently.
      this.opts.log('debug', `unhandled message target ${target}`)
    }
  }

  answerDialog(id: string, result: number): void {
    this.ch.message?.send(transactionComplete(id, { Result: result }))
  }

  private onHandshake(): void {
    const ctl = this.ch.control
    const inp = this.ch.input
    const msg = this.ch.message
    if (!ctl || !inp || !msg) return
    ctl.send(control.authorization())
    ctl.send(control.gamepad(0, false))
    setTimeout(() => {
      if (ctl.readyState !== 'open') return
      for (const slot of this.input.activeSlots()) ctl.send(control.gamepad(slot, true))
    }, 400)
    inp.send(encodeClientMetadata(this.seq++, 1, performance.now()))
    for (const m of clientConfiguration(1920, 1080, this.installId())) msg.send(m)
    this.input.attachKeyboardMouse(this.renderer.element)
    this.opts.log('info', 'handshake complete; input active')
  }

  private installId(): string {
    const key = 'nexus.installId'
    let id = localStorage.getItem(key)
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem(key, id)
    }
    return id
  }

  private onPadsChanged(pads: ConnectedPad[]): void {
    this.emit('pads', pads)
    const ctl = this.ch.control
    if (ctl?.readyState === 'open') for (const p of pads) ctl.send(control.gamepad(p.slot, true))
  }

  private sendInput(states: GamepadState[]): void {
    const dc = this.ch.input
    if (!dc || dc.readyState !== 'open') return
    const now = performance.now()
    const meta = this.metaQueue.splice(0, 30)
    dc.send(encodeInputReport(this.seq++, now, states, meta, now))
  }

  private flushMetadata(): void {
    const dc = this.ch.input
    if (!dc || dc.readyState !== 'open') {
      this.metaQueue = []
      return
    }
    const now = performance.now()
    dc.send(encodeInputReport(this.seq++, now, [], this.metaQueue.splice(0, 30), now))
  }

  private onInputMessage(buf: ArrayBuffer): void {
    const m = decodeServerInput(buf)
    if (m.kind === 'vibration') this.input.vibrate(m.report)
    else if (m.kind === 'server-metadata') this.serverDims = { width: m.width, height: m.height }
  }

  // ----- control -----

  requestKeyframe(): void {
    const now = performance.now()
    if (now - this.lastKeyframeReq < 1000) return
    this.lastKeyframeReq = now
    if (this.ch.control?.readyState === 'open') {
      this.ch.control.send(control.keyframe())
      this.opts.log('info', 'keyframe requested')
    }
  }

  private applyJitterTarget(ms: number | null): void {
    const r = this.videoReceiver as unknown as Record<string, unknown> | null
    if (!r) return
    // Standard RTCRtpReceiver.jitterBufferTarget (ms); legacy Chromium playoutDelayHint (s) as fallback.
    if ('jitterBufferTarget' in r) r.jitterBufferTarget = ms
    else if ('playoutDelayHint' in r) r.playoutDelayHint = ms === null ? undefined : ms / 1000
  }

  /** Applies a profile while streaming. Returns true when the change needs a new session to take effect. */
  private sharpnessOverride: number | null = null
  /** The profile as drawn: with the per-game auto sharpness in place of the profile's strength. */
  private drawn(p: StreamProfileSettings): StreamProfileSettings {
    return this.sharpnessOverride !== null && p.sharpen !== 'none' ? { ...p, sharpness: this.sharpnessOverride } : p
  }

  /** Auto sharpness for the game in front (null: the profile's own strength). */
  async setSharpnessOverride(v: number | null): Promise<void> {
    if (v === this.sharpnessOverride) return
    this.sharpnessOverride = v
    if (this.enhancementLevel === 2) await this.renderer.configure(this.drawn(this.opts.profile))
  }

  async applyProfile(p: StreamProfileSettings): Promise<boolean> {
    const prev = this.opts.profile
    this.opts.profile = p
    await this.renderer.configure(this.drawn(p))
    this.enhancementLevel = p.renderMode === 'enhanced' ? 2 : 0
    this.applyJitterTarget(p.jitterBufferTargetMs)
    this.adaptive.updateConfig({
      adaptiveJitter: p.adaptiveJitter,
      baseJitterTargetMs: p.jitterBufferTargetMs,
      jitterCeilingMs: p.jitterBufferCeilingMs,
      conservative: p.conservativeAdaptation,
      autoKeyframe: p.autoKeyframeRecovery,
      enhanced: p.renderMode === 'enhanced',
      resolution: p.resolution
    })
    return prev.resolution !== p.resolution || prev.codec !== p.codec || prev.maxBitrateKbps !== p.maxBitrateKbps
  }

  setControllerConfig(c: ControllerSettings): void {
    this.opts.controller = c
    this.input.setConfig(c)
    if (c.kbmMode === 'off') this.input.detachKeyboardMouse()
    else if (this.state === 'streaming') this.input.attachKeyboardMouse(this.renderer.element)
  }

  setAudioConfig(a: AudioSettings): void {
    this.opts.audio = a
    this.audio.configure(a)
  }

  // ----- telemetry -----

  private async keepalive(): Promise<void> {
    if (!this.handle) return
    try {
      await this.opts.transport.keepalive(this.handle.sessionId)
    } catch (e) {
      if (e instanceof TransportError && e.status === 404) void this.connectionLost('session-expired')
      else this.opts.log('warn', `keepalive failed: ${(e as Error).message}`)
    }
  }

  private async sampleStats(): Promise<void> {
    const pc = this.pc
    if (!pc) return
    let report: RTCStatsReport
    try {
      report = await pc.getStats()
    } catch {
      return
    }
    const snap = this.collector.compute(report.values() as Iterable<StatEntry>, Date.now(), this.renderer)
    this.lastSnapshot = snap
    this.emit('stats', snap)
    this.aggregate(snap)

    // Decoder stall watchdog: no new frames for 2 consecutive seconds while connected.
    if (this.state === 'streaming' && this.opts.profile.autoKeyframeRecovery) {
      if (snap.framesDecoded === this.lastFramesDecoded) this.stallSamples++
      else this.stallSamples = 0
      if (this.stallSamples === 2) {
        this.requestKeyframe()
        this.emit('decision', { t: Date.now(), condition: this.adaptive.currentCondition, action: 'keyframe', explanation: 'No new video frames for 2 seconds. Requested a keyframe to restart the picture.' })
      }
    }
    this.lastFramesDecoded = snap.framesDecoded

    const r = this.adaptive.evaluate(snap, Date.now())
    if (r.commands.jitterTargetMs !== undefined) this.applyJitterTarget(r.commands.jitterTargetMs)
    if (r.commands.requestKeyframe) this.requestKeyframe()
    if (r.commands.enhancementLevel !== undefined && r.commands.enhancementLevel < this.enhancementLevel) {
      this.enhancementLevel = r.commands.enhancementLevel
      const p = this.drawn(this.opts.profile)
      const reduced: StreamProfileSettings =
        this.enhancementLevel === 1
          ? { ...p, upscaler: 'bilinear', deband: false, artifactReduction: false }
          : { ...p, renderMode: 'direct' }
      await this.renderer.configure(reduced)
    }
    for (const d of r.decisions) this.emit('decision', d)
  }

  private aggregate(s: StreamStatsSnapshot): void {
    if (s.width && s.height) {
      const k = `${s.width}x${s.height}`
      this.resolutionSeconds.set(k, (this.resolutionSeconds.get(k) ?? 0) + 1)
    }
    this.agg.rtt.push(s.rttMs)
    this.agg.jitter.push(s.jitterMs)
    if (s.bitrateKbps > 0) this.agg.kbps.push(s.bitrateKbps)
    this.agg.dropped = s.framesDropped
    this.agg.decoded = s.framesDecoded
    this.agg.lost = Math.max(this.agg.lost, s.packetsLost)
    this.agg.recv = Math.max(this.agg.recv, s.packetsReceived)
    this.agg.freezes = Math.max(this.agg.freezes, s.freezeCount)
    this.lossAcc.lost += s.packetLossPct
    this.lossAcc.recv++
    if (this.lossAcc.recv >= 5) {
      this.agg.timeline.push({ t: s.t, rtt: s.rttMs, jitter: s.jitterMs, loss: this.lossAcc.lost / this.lossAcc.recv, kbps: s.bitrateKbps })
      if (this.agg.timeline.length > 1440) this.agg.timeline.shift()
      this.lossAcc = { lost: 0, recv: 0 }
    }
  }

  latestStats(): StreamStatsSnapshot | null {
    return this.lastSnapshot
  }

  serverVideoDims(): { width: number; height: number } {
    return this.serverDims
  }

  currentJitterTarget(): number {
    return this.adaptive.currentJitterTarget
  }

  buildRecord(): SessionRecord {
    const a = this.agg
    const minutes = Math.max(1, (Date.now() - this.startedAt) / 60000)
    const lossPct = a.recv + a.lost > 0 ? (a.lost / (a.recv + a.lost)) * 100 : null
    const droppedPct = a.decoded + a.dropped > 0 ? (a.dropped / (a.decoded + a.dropped)) * 100 : null
    const s = this.lastSnapshot
    return {
      id: crypto.randomUUID(),
      consoleId: this.opts.serverId,
      consoleName: this.opts.consoleName,
      profileId: this.opts.profileId,
      startedAt: this.startedAt,
      endedAt: Date.now(),
      endReason: this.endReason,
      summary: {
        medianRttMs: a.rtt.percentile(50),
        p95RttMs: a.rtt.percentile(95),
        medianJitterMs: a.jitter.percentile(50),
        avgBitrateKbps: a.kbps.mean(),
        lossPct,
        droppedPct,
        resolution: s && s.width ? `${s.width}x${s.height}` : '—',
        codec: this.negotiatedCodec,
        candidateType: s?.candidateType ?? '—',
        requestedTier: this.opts.profile.resolution,
        resolutionsSeen: [...this.resolutionSeconds].map(([resolution, seconds]) => ({ resolution, seconds })).sort((a, b) => b.seconds - a.seconds),
        serverResolution: this.serverDims.width ? `${this.serverDims.width}x${this.serverDims.height}` : undefined,
        negotiation: this.negotiation,
        stabilityScore: a.rtt.length
          ? stabilityScore({ jitterP95: a.jitter.percentile(95), lossPct: lossPct ?? 0, droppedPct: droppedPct ?? 0, rttStd: a.rtt.stddev(), freezesPerMin: a.freezes / minutes })
          : null
      },
      timeline: a.timeline
    }
  }

  /** True when the session produced enough data to be worth recording in history. */
  hasData(): boolean {
    return this.agg.rtt.length > 3
  }
}

/** Plain-language reason shown while reconnecting. Exported for tests. */
export function reconnectReason(code: string): string {
  const text: Record<string, string> = {
    'network-interrupted': 'Connection lost',
    'ice-failed': "Couldn't reach your console",
    'no-video': "The picture didn't start",
    'connect-failed': "Couldn't start the session",
    'channel-closed': 'The console closed the connection',
    'session-expired': 'The session expired'
  }
  return text[code] ?? 'Connection problem'
}

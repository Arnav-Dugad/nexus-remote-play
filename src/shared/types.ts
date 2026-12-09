// Shared types used by the main process, the preload bridge, the streaming engine and the UI.
// Pure TypeScript: no Electron, Node or DOM imports, so the engine can be reused on other platforms.

export type ResolutionTier = '720p' | '1080p' | '1080p-hq'
export type CodecPreference = 'auto' | 'h264-high' | 'h264-main' | 'h264-baseline' | 'hevc'
export type RenderMode = 'direct' | 'enhanced'
export type UpscalerKind = 'bilinear' | 'lanczos' | 'fsr1'
export type SharpenKind = 'none' | 'cas' | 'rcas'
export type ScalingMode = 'fit' | 'fill' | 'stretch'
export type OutputResolution = 'native' | '1080p' | '1440p' | '1600p' | '2160p'
export type ColorRangeMode = 'auto' | 'expand-limited'
export type OverlayLevel = 'off' | 'minimal' | 'detailed' | 'engineering'
export type GpuPreference = 'high-performance' | 'low-power' | 'system'
export type ProfileId = 'competitive' | 'balanced' | 'cinematic' | 'long-distance' | string

/** Everything that defines how a stream is requested, received and rendered. */
export interface StreamProfileSettings {
  resolution: ResolutionTier
  codec: CodecPreference
  /** Requested maximum receive bitrate in kbit/s, 0 = let the console decide. Advisory (SDP b=AS). */
  maxBitrateKbps: number
  /** Jitter buffer target in ms; null lets WebRTC adapt automatically. */
  jitterBufferTargetMs: number | null
  /** Allow NEXUS Adaptive to move the jitter buffer target within [0, jitterBufferCeilingMs]. */
  adaptiveJitter: boolean
  jitterBufferCeilingMs: number
  renderMode: RenderMode
  upscaler: UpscalerKind
  sharpen: SharpenKind
  sharpness: number // 0..1
  outputResolution: OutputResolution
  scalingMode: ScalingMode
  colorRange: ColorRangeMode
  brightness: number // -0.5..0.5
  contrast: number // 0.5..1.5
  saturation: number // 0..2
  gamma: number // 0.7..1.4
  deband: boolean
  debandStrength: number // 0..1
  artifactReduction: boolean
  artifactStrength: number // 0..1
  /** Request a keyframe automatically when a freeze or decode stall is detected. */
  autoKeyframeRecovery: boolean
  /** Conservative adaptation thresholds (long-distance links). */
  conservativeAdaptation: boolean
}

export interface StreamProfile {
  id: ProfileId
  name: string
  description: string
  builtIn: boolean
  settings: StreamProfileSettings
}

export interface ControllerSettings {
  leftStickDeadzone: number // 0..0.5 radial
  rightStickDeadzone: number
  leftTriggerDeadzone: number // 0..0.5
  rightTriggerDeadzone: number
  vibration: boolean
  vibrationIntensity: number // 0..1
  triggerRumble: boolean
  /** Button remapping: target Xbox button -> source standard-gamepad button index. */
  buttonMap: Record<string, number>
  /** Hold View+Menu for this many ms to press the Xbox (Nexus) button. 0 disables. */
  guideChordMs: number
  /** off: never; auto: whenever no controller is connected; on: always (merged with any controller). */
  kbmMode: KbmMode
  /** Keyboard layout in use when a stream starts (switch in-game with layoutSwitchKey). */
  kbmLayout: KbmLayout
  /** Key that cycles On foot -> Driving -> Menus while playing. '' disables. */
  layoutSwitchKey: string
  mouse: MouseLookSettings
  /** Mouse button / wheel -> virtual controller control. */
  mouseMap: Record<MouseInput, string>
  keyMap: Record<string, string> // KeyboardEvent.code -> Xbox button / axis name
}

export type KbmMode = 'off' | 'auto' | 'on'
export type KbmLayout = 'foot' | 'driving' | 'menus'

/** What to switch to automatically while a particular game is being played. */
export interface GameSetup {
  name: string
  profileId?: string
  kbmLayout?: KbmLayout
}
export type MouseInput = 'Left' | 'Right' | 'Middle' | 'Back' | 'Forward' | 'WheelUp' | 'WheelDown'

/** Mouse motion -> right stick ("mouse look"). */
export interface MouseLookSettings {
  sensitivity: number // 0.1..5
  /** Vertical sensitivity relative to horizontal. */
  yRatio: number // 0.3..2
  invertY: boolean
  /** Minimum stick deflection for any movement, to get past games' built-in stick deadzones. */
  antiDeadzone: number // 0..0.5
  /** Response exponent: <1 boosts small movements, >1 adds precision at low speed. */
  curve: number // 0.4..2
  /** Velocity smoothing time constant in ms. Lower is more responsive. */
  smoothingMs: number // 2..40
}

export interface AudioSettings {
  outputDeviceId: string // '' = system default
  volume: number // 0..1
  muted: boolean
  microphone: boolean
  inputDeviceId: string
  /** Night mode: dynamic range compression so explosions are quieter and dialogue louder. */
  nightMode: boolean
}

export interface NetworkSettings {
  preferIPv6: boolean
  /** Optional user-controlled STUN/TURN servers. Empty = none (direct ICE only). */
  iceServers: { urls: string; username?: string; credential?: string }[]
  forceRelay: boolean
  disableMdnsHostObfuscation: boolean
}

export interface DisplaySettings {
  startFullscreen: boolean
  /** Open the app itself in full screen (TV / couch setup). */
  launchFullscreen: boolean
  /** Tint the interface and show animated art from the game you last played. */
  gameTheme: boolean
  /** Interface accent: Xbox green, or the colour from the player's Xbox profile. */
  accent: 'xbox' | 'profile'
  overlayLevel: OverlayLevel
  overlayPosition: { x: number; y: number }
  overlayScale: number
  overlayOpacity: number
  hideToolbarAfterMs: number
}

export interface Settings {
  schemaVersion: number
  onboardingComplete: boolean
  /** Last app version whose release notes the user has seen. */
  lastSeenVersion: string
  activeProfileId: ProfileId
  customProfiles: StreamProfile[]
  lastConsoleId: string | null
  favoriteConsoleId: string | null
  locale: string
  controller: ControllerSettings
  audio: AudioSettings
  network: NetworkSettings
  display: DisplaySettings
  gpuPreference: GpuPreference
  reducedMotion: 'system' | 'on' | 'off'
  /** Interface zoom (page zoom outside of streaming), 0.8 to 1.5. */
  uiScale: number
  /** Soft navigation sounds when moving around with a controller. */
  uiSounds: boolean
  /** Windows notifications when friends come online or start a game (never during a stream). */
  friendAlerts: 'off' | 'favorites' | 'all'
  /** Tips on Home: shown until dismissed; ids of the ones already seen. */
  tips: { show: boolean; dismissed: string[] }
  /** Closing the window keeps the app running in the notification area (tray). */
  keepRunning: boolean
  /** Start (hidden, in the tray) when Windows starts. Needs keepRunning. */
  startWithWindows: boolean
  /** "Record that": keep the last 30–60 s of a stream ready to save with F6 (uses the video encoder continuously). */
  replayBuffer: boolean
  /** Game Network Mode: Wi-Fi streaming mode, Best performance power and priority while streaming. */
  gameNetworkMode: boolean
  /** Per-game setups, keyed by decimal Xbox title ID: applied when that game is in front. */
  perGame: Record<string, GameSetup>
  /** Profile to use automatically per network: 'ethernet' or 'wifi:<sha-256 of the network name, 16 hex>'. */
  networkProfiles: Record<string, string>
  autoReconnect: boolean
  /** Reconnect once when the console starts a stream at 720p on a healthy connection. */
  retryLowStart: boolean
  /** Sharpening strength judged from each game's picture and learned per game (decimal title ID). */
  autoSharpness: { on: boolean; games: Record<string, { name: string; value: number; sessions: number }> }
  /** Phone companion: a read-only page on the home network (off unless turned on). */
  companion: { on: boolean }
  maxReconnectAttempts: number
  autoCheckUpdates: boolean
  telemetryOptIn: boolean
  /** Experimental features are hidden unless enabled here. */
  experimental: { microphone: boolean; h264Level42: boolean }
}

// ----- Account / consoles -----

export interface AccountInfo {
  signedIn: boolean
  gamertag?: string
  xuid?: string
  method?: 'xal' | 'device-code'
}

export type ConsolePowerState = 'On' | 'ConnectedStandby' | 'Off' | 'Unknown' | string

export interface ConsoleInfo {
  serverId: string
  name: string
  consoleType: string // XboxSeriesX, XboxSeriesS, XboxOne, ...
  powerState: ConsolePowerState
  remotePlayEnabled: boolean
  /** True when the console reports it can be woken via the cloud (instant-on/sleep). */
  wakeSupported: boolean
  outOfHomeWarning?: boolean
  storage?: { total?: number; free?: number }
}

export type PowerCommand = 'WakeUp' | 'TurnOff' | 'Reboot'

/** A game from the user's Xbox title history. */
export interface TitleInfo {
  titleId: string
  name: string
  /** HTTPS box-art URL, when Xbox Live provides one. */
  image?: string
  lastPlayed?: number
  devices: string[]
  /** Microsoft Store product ID (12 characters), used to open the game on the console. */
  productId?: string
  /** Achievement progress 0–100, when the game has achievements. */
  progress?: number
  /** Achievements unlocked and Gamerscore for this game (total count when Xbox Live reports it). */
  achievements?: { earned: number; total?: number; gamerscore: number; maxGamerscore: number }
  /** Minutes played on Xbox, from Xbox Live statistics. */
  minutesPlayed?: number
}

/** A wireless or wired Xbox controller's battery as Windows reports it. */
export interface PadBattery {
  slot: number
  wired: boolean
  level: 0 | 1 | 2 | 3 | null
}

/** What Game Network Mode managed to do for the current stream. */
export interface NetModeStatus {
  wifi: 'optimized' | 'not-wifi' | 'unavailable'
  power: 'best' | 'already' | 'unavailable'
  priority: boolean
}

/** A game's public Store listing, for game pages and the library. */
export interface GameDetails {
  productId: string
  title: string
  shortDescription?: string
  description?: string
  developer?: string
  publisher?: string
  genre?: string
  released?: number
  /** Wide key art (HTTPS, Store image host). */
  hero?: string
  titledHero?: string
  boxArt?: string
  screenshots: string[]
  /** The Store's own classification. */
  kind?: 'game' | 'app'
}

/** A game or app installed on a console. */
export interface InstalledApp {
  name: string
  titleId: string
  productId?: string
  isGame: boolean
  sizeBytes: number
  lastActive?: number
}

/** What a setup file contains, shown before importing it. */
export interface BackupSummary {
  appVersion: string
  exportedAt: string
  profiles: number
  games: number
  networks: number
  images: number
  sessions: number
}

/** The signed-in player's Xbox profile. */
export interface PlayerProfile {
  gamertag: string
  gamerscore: number
  /** HTTPS gamerpic on an Xbox image host. */
  picture?: string
  /** The player's Xbox profile colour ("rrggbb"), when set. */
  color?: string
}

export interface AchievementInfo {
  id: string
  name: string
  /** Unlocked: what was done. Locked: how to get it ("Secret achievement" for hidden ones). */
  description: string
  unlocked: boolean
  unlockedAt?: number
  gamerscore: number
  /** HTTPS icon on an Xbox image host. */
  icon?: string
  /** Percentage of players who have it, when Xbox Live reports it. */
  rarity?: number
}

export interface AchievementSummary {
  titleId: string
  earned: number
  total: number
  gamerscore: number
  maxGamerscore: number
  /** Locked first (most common, i.e. likely next, first), then unlocked newest first. */
  list: AchievementInfo[]
}

/** Xbox Live service status (public status page). */
export interface XboxStatusInfo {
  ok: boolean
  issues: { service: string; scenarios: string[]; level: string }[]
  checkedAt: number
}

/** What a game supports on Xbox (from its Xbox Live title details), most notable first. */
export interface GameFeature {
  /** Xbox Live attribute name, e.g. "Capability4k". */
  id: string
  /** Plain-language label, e.g. "4K Ultra HD" or "Online multiplayer (2–12)". */
  label: string
  kind: 'visual' | 'audio' | 'play' | 'service'
}

/** A game in the foreground on one of the user's consoles right now (Xbox Live presence). Never logged. */
export interface NowPlaying {
  titleId: string
  name: string
  /** The game's own status line ("Story Mission in Chapter 2"), when it reports one. */
  detail?: string
  /** Console family: Xbox Series X|S or Xbox One. */
  family: 'series' | 'one'
  /** When the presence last changed (ms). */
  since?: number
}

/** A friend and what they are doing right now (peoplehub). Never logged or stored. */
/** One conversation in the Xbox messages inbox (read-only), newest message only. */
export interface MessageThread {
  id: string
  /** The other people in it (you left out); empty for messages from Xbox itself. */
  people: { xuid: string; gamertag: string; picture?: string }[]
  group: boolean
  /** Sent by Xbox (offers, announcements), not by a player. */
  system: boolean
  /** The newest message's text; empty when it only holds an attachment. */
  text: string
  /** Who sent the newest message: 'you', 'xbox' or a gamertag. */
  from: string
  /** A web link the message carries (https only), with its button text. */
  link?: { label: string; url: string }
  at: number
  unread: boolean
}

export interface MessageInbox {
  threads: MessageThread[]
  unread: number
  total: number
}

/** What the phone companion shows while streaming (pushed by the stream screen). */
export interface CompanionState {
  streaming: boolean
  consoleName?: string
  title?: string
  titleId?: string
  art?: string
  startedAt?: number
  stats?: { rttMs: number | null; fps: number; resolution: string; bitrateKbps: number; lossPct: number; stability: number | null }
}

export interface FriendInfo {
  xuid: string
  gamertag: string
  /** HTTPS gamerpic on an Xbox image host, when available. */
  picture?: string
  online: boolean
  favorite: boolean
  /** "Online", "Last seen 2h ago: Xbox App", or the game they are playing. */
  status: string
  /** Set when the friend is in a game. */
  playing?: string
  /** Their Gamerscore, when Xbox Live shares it. */
  gamerscore?: number
  /** When you became friends (ms). */
  friendsSince?: number
}

/** A screenshot or clip saved by the app. */
export interface CaptureFile {
  name: string
  kind: 'screenshot' | 'clip'
  size: number
  modified: number
  /** Served URL (nexus-capture://) for previews. */
  url: string
  /** The game it was taken in, when known. */
  game?: string
}

// ----- Streaming session signaling (main <-> engine) -----

export interface StartSessionOptions {
  serverId: string
  resolution: ResolutionTier
  locale: string
}

export interface SessionHandle {
  sessionId: string
  sessionPath: string
}

export type ProvisionState = 'Provisioning' | 'Provisioned' | 'ReadyToConnect' | 'WaitingForResources' | 'Failed' | string

export interface SdpAnswer {
  sdp: string
  status?: string
  [key: string]: unknown
}

export interface RemoteIceCandidate {
  candidate: string
  sdpMid?: string | null
  sdpMLineIndex?: number | string | null
  messageType?: string
  usernameFragment?: string | null
}

// ----- Telemetry -----

export interface StreamStatsSnapshot {
  t: number
  connected: boolean
  codec: string
  width: number
  height: number
  fps: number
  bitrateKbps: number
  rttMs: number | null
  jitterMs: number | null
  packetLossPct: number
  packetsLost: number
  packetsReceived: number
  framesDecoded: number
  framesDropped: number
  framesDroppedPct: number
  freezeCount: number
  nackCount: number
  pliCount: number
  decodeMsAvg: number | null
  jitterBufferMs: number | null
  jitterBufferTargetMs: number | null
  processingDelayMs: number | null
  interFrameStdMs: number | null
  availableIncomingKbps: number | null
  audioConcealedPct: number
  audioJitterBufferMs: number | null
  candidateType: string
  remoteCandidateType: string
  protocol: string
  localAddress: string
  remoteAddress: string
  relayed: boolean
  ipv6: boolean
  decoderImplementation: string
  powerEfficientDecoder: boolean | null
  /** receive -> present latency measured per frame via requestVideoFrameCallback (median of last window) */
  receiveToPresentMs: number | null
  receiveToPresentP95Ms: number | null
  renderGpuMs: number | null
  displayFps: number
}

export interface AdaptiveDecision {
  t: number
  condition: AdaptiveCondition
  action: string
  explanation: string
}

export type AdaptiveCondition =
  | 'healthy'
  | 'bandwidth-congestion'
  | 'latency-spike'
  | 'sustained-loss'
  | 'wifi-interference'
  | 'decoder-overload'
  | 'gpu-overload'
  | 'unstable-pacing'

export interface SessionRecord {
  id: string
  consoleId: string
  consoleName: string
  profileId: string
  startedAt: number
  endedAt: number
  endReason: string
  summary: {
    medianRttMs: number | null
    p95RttMs: number | null
    medianJitterMs: number | null
    avgBitrateKbps: number | null
    lossPct: number | null
    droppedPct: number | null
    resolution: string
    codec: string
    candidateType: string
    stabilityScore: number | null
    /** Tier requested from the console for this session. */
    requestedTier?: string
    /** Every decoded resolution observed, with the seconds spent at each (Xbox changes it dynamically). */
    resolutionsSeen?: { resolution: string; seconds: number }[]
    /** Video size the console reported on the input channel, if any. */
    serverResolution?: string
    /** Game being played, when the console reported it. */
    title?: string
    /** The console started below the requested resolution on a healthy link: reconnected automatically, or offered a button. */
    lowStart?: 'retried' | 'prompted'
    /** H.264 negotiation details for diagnosing resolution caps. */
    negotiation?: { offeredLevels: string[]; answerFmtp: string; levelOverride: boolean }
  }
  /** Down-sampled timeline (one point per 5s) for Network Lab charts. */
  timeline: { t: number; rtt: number | null; jitter: number | null; loss: number; kbps: number }[]
}

export interface UpdateStatus {
  state: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error' | 'disabled'
  version?: string
  progress?: number
  message?: string
  releaseNotes?: string
}

export interface NetworkProbeResult {
  interfaces: { name: string; family: 'IPv4' | 'IPv6'; address: string; internal: boolean }[]
  connectionType: 'wifi' | 'ethernet' | 'unknown'
  wifi?: { ssid?: string; signalPct?: number; radioType?: string; band?: string; channel?: string; receiveRateMbps?: number; transmitRateMbps?: number }
  regionHost?: string
  tcpRttSamplesMs: number[]
  tcpRttMedianMs: number | null
  tcpRttJitterMs: number | null
  ipv6Reachable: boolean | null
  route?: string[]
  errors: string[]
}

export interface HardwareInfo {
  gpus: { vendor: string; device: string; driver?: string; active: boolean }[]
  hardwareDecodeH264: boolean | null
  hardwareDecodeHevc: boolean | null
  displays: { width: number; height: number; scaleFactor: number; refreshHz: number; primary: boolean }[]
  cpuModel: string
  cpuCores: number
  memoryGb: number
  gpuPreference: GpuPreference
  /** The Windows GPU choice was just changed; it applies after the app restarts. */
  gpuRestartNeeded?: boolean
}

export interface LogEntryForUi {
  t: number
  level: 'debug' | 'info' | 'warn' | 'error'
  scope: string
  message: string
}

export interface UserFacingError {
  code: string
  title: string
  message: string
  actions: string[]
}

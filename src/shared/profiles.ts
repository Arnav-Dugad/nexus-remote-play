import type { StreamProfile, StreamProfileSettings } from './types'

/**
 * Built-in streaming profiles.
 *
 * Notes on what each knob really does (see ARCHITECTURE.md):
 * - `resolution` is requested from the console through the session's device profile. The console
 *   negotiates the final value; Arnav Xbox Streaming always shows the measured stream resolution.
 * - `jitterBufferTargetMs` maps to RTCRtpReceiver.jitterBufferTarget (0 = minimum WebRTC allows).
 * - `renderMode: 'direct'` presents the decoded video element with no extra GPU pass (lowest latency,
 *   NVIDIA RTX Video Super Resolution can be applied by the driver when enabled in NVIDIA settings).
 * - `renderMode: 'enhanced'` runs the WebGPU pipeline (adds roughly one display refresh of latency
 *   plus the measured GPU time shown in the overlay).
 */
export const BASE_PROFILE: StreamProfileSettings = {
  resolution: '1080p',
  codec: 'auto',
  maxBitrateKbps: 0,
  jitterBufferTargetMs: null,
  adaptiveJitter: true,
  jitterBufferCeilingMs: 40,
  renderMode: 'enhanced',
  upscaler: 'fsr1',
  sharpen: 'rcas',
  sharpness: 0.3,
  outputResolution: 'native',
  scalingMode: 'fit',
  colorRange: 'auto',
  brightness: 0,
  contrast: 1,
  saturation: 1,
  gamma: 1,
  deband: false,
  debandStrength: 0.4,
  artifactReduction: false,
  artifactStrength: 0.3,
  autoKeyframeRecovery: true,
  conservativeAdaptation: false
}

export const BUILT_IN_PROFILES: StreamProfile[] = [
  {
    id: 'competitive',
    name: 'Competitive',
    description: 'Minimum achievable latency. Smallest jitter buffer, no extra GPU pass, aggressive recovery.',
    builtIn: true,
    settings: {
      ...BASE_PROFILE,
      jitterBufferTargetMs: 0,
      adaptiveJitter: false,
      jitterBufferCeilingMs: 0,
      renderMode: 'direct',
      upscaler: 'bilinear',
      sharpen: 'none',
      sharpness: 0
    }
  },
  {
    id: 'balanced',
    name: 'Balanced',
    description: 'Recommended. Low latency with light FSR upscaling and sharpening, adaptive buffering.',
    builtIn: true,
    settings: { ...BASE_PROFILE }
  },
  {
    id: 'cinematic',
    name: 'Cinematic',
    description: 'Highest source quality tier, FSR upscaling, artifact reduction and debanding.',
    builtIn: true,
    settings: {
      ...BASE_PROFILE,
      resolution: '1080p-hq',
      jitterBufferCeilingMs: 60,
      sharpness: 0.5,
      deband: true,
      artifactReduction: true,
      artifactStrength: 0.35
    }
  },
  {
    id: 'long-distance',
    name: 'Long Distance',
    description: 'For international links (e.g. Saudi Arabia to India). Adaptive jitter buffer, conservative thresholds, fast keyframe recovery.',
    builtIn: true,
    settings: {
      ...BASE_PROFILE,
      resolution: '1080p',
      adaptiveJitter: true,
      jitterBufferCeilingMs: 80,
      sharpness: 0.35,
      artifactReduction: true,
      artifactStrength: 0.4,
      conservativeAdaptation: true
    }
  }
]

/**
 * The one profile the app uses, chosen on its own from the last session (no profile to pick):
 * - At home (the last stream went direct, under 30 ms): the highest source tier with light
 *   artifact reduction; adaptive buffering stays near zero on a clean network.
 * - Anything else (relayed, far, or no history yet): Long Distance's steadier settings.
 * The Adaptive Engine tunes the jitter buffer during the stream either way, and auto sharpness
 * sets the sharpening per game. Exported for tests.
 */
export function autoProfile(last?: { candidateType?: string; medianRttMs?: number | null } | null): StreamProfile {
  const near = !!last && last.candidateType === 'host' && last.medianRttMs !== null && last.medianRttMs !== undefined && last.medianRttMs < 30
  const base = BUILT_IN_PROFILES.find((p) => p.id === (near ? 'balanced' : 'long-distance'))!
  return {
    id: 'auto',
    name: 'Automatic',
    description: near ? 'At home: highest picture quality.' : 'Away from home: steadier stream.',
    builtIn: true,
    settings: near ? { ...base.settings, resolution: '1080p-hq', artifactReduction: true, artifactStrength: 0.3 } : { ...base.settings }
  }
}

export function getProfile(id: string, custom: StreamProfile[]): StreamProfile {
  return (
    BUILT_IN_PROFILES.find((p) => p.id === id) ??
    custom.find((p) => p.id === id) ??
    BUILT_IN_PROFILES[1]
  )
}

export function allProfiles(custom: StreamProfile[]): StreamProfile[] {
  return [...BUILT_IN_PROFILES, ...custom]
}

const clamp = (v: unknown, lo: number, hi: number, d: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d

const oneOf = <T extends string>(v: unknown, values: readonly T[], d: T): T =>
  typeof v === 'string' && (values as readonly string[]).includes(v) ? (v as T) : d

/** Validates an untrusted (imported / persisted) profile settings object. */
export function sanitizeProfileSettings(raw: unknown): StreamProfileSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const b = BASE_PROFILE
  return {
    resolution: oneOf(r.resolution, ['720p', '1080p', '1080p-hq'] as const, b.resolution),
    codec: oneOf(r.codec, ['auto', 'h264-high', 'h264-main', 'h264-baseline', 'hevc'] as const, b.codec),
    maxBitrateKbps: clamp(r.maxBitrateKbps, 0, 150000, b.maxBitrateKbps),
    jitterBufferTargetMs: r.jitterBufferTargetMs === null ? null : clamp(r.jitterBufferTargetMs, 0, 4000, 0),
    adaptiveJitter: typeof r.adaptiveJitter === 'boolean' ? r.adaptiveJitter : b.adaptiveJitter,
    jitterBufferCeilingMs: clamp(r.jitterBufferCeilingMs, 0, 400, b.jitterBufferCeilingMs),
    renderMode: oneOf(r.renderMode, ['direct', 'enhanced'] as const, b.renderMode),
    upscaler: oneOf(r.upscaler, ['bilinear', 'lanczos', 'fsr1'] as const, b.upscaler),
    sharpen: oneOf(r.sharpen, ['none', 'cas', 'rcas'] as const, b.sharpen),
    sharpness: clamp(r.sharpness, 0, 1, b.sharpness),
    outputResolution: oneOf(r.outputResolution, ['native', '1080p', '1440p', '1600p', '2160p'] as const, b.outputResolution),
    scalingMode: oneOf(r.scalingMode, ['fit', 'fill', 'stretch'] as const, b.scalingMode),
    colorRange: oneOf(r.colorRange, ['auto', 'expand-limited'] as const, b.colorRange),
    brightness: clamp(r.brightness, -0.5, 0.5, b.brightness),
    contrast: clamp(r.contrast, 0.5, 1.5, b.contrast),
    saturation: clamp(r.saturation, 0, 2, b.saturation),
    gamma: clamp(r.gamma, 0.7, 1.4, b.gamma),
    deband: typeof r.deband === 'boolean' ? r.deband : b.deband,
    debandStrength: clamp(r.debandStrength, 0, 1, b.debandStrength),
    artifactReduction: typeof r.artifactReduction === 'boolean' ? r.artifactReduction : b.artifactReduction,
    artifactStrength: clamp(r.artifactStrength, 0, 1, b.artifactStrength),
    autoKeyframeRecovery: typeof r.autoKeyframeRecovery === 'boolean' ? r.autoKeyframeRecovery : b.autoKeyframeRecovery,
    conservativeAdaptation: typeof r.conservativeAdaptation === 'boolean' ? r.conservativeAdaptation : b.conservativeAdaptation
  }
}

/** Validates an imported profile file. Throws with a readable message when it is not a streaming profile. */
export function parseProfileImport(json: string, existingIds: string[]): StreamProfile {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('The file is not valid JSON.')
  }
  const d = data as Record<string, unknown>
  if (!d || typeof d !== 'object' || d.format !== 'nexus-profile' || typeof d.profile !== 'object') {
    throw new Error('This file is not a streaming profile for this app.')
  }
  const p = d.profile as Record<string, unknown>
  const name = typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 48) : 'Imported profile'
  let id = `custom-${slug(name)}`
  let n = 2
  while (existingIds.includes(id)) id = `custom-${slug(name)}-${n++}`
  return {
    id,
    name,
    description: typeof p.description === 'string' ? p.description.slice(0, 200) : 'Imported profile',
    builtIn: false,
    settings: sanitizeProfileSettings(p.settings)
  }
}

export function serializeProfile(profile: StreamProfile): string {
  return JSON.stringify(
    { format: 'nexus-profile', version: 1, profile: { name: profile.name, description: profile.description, settings: profile.settings } },
    null,
    2
  )
}

export function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'profile'
}

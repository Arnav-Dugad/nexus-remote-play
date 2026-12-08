import type { CodecPreference } from '../../shared/types'

export interface CodecCapability {
  mimeType: string
  clockRate?: number
  channels?: number
  sdpFmtpLine?: string
}

const h264Profile = (c: CodecCapability) => /profile-level-id=([0-9a-f]{2})/i.exec(c.sdpFmtpLine ?? '')?.[1]?.toLowerCase() ?? ''

/**
 * Orders the receiver's video codec capabilities according to the user's preference.
 * Only codecs the local browser can actually decode are ever offered, and the console picks the
 * final codec from this list, so an unsupported preference silently falls back to H.264.
 *
 * Retransmission (rtx), redundancy (red) and FEC (ulpfec/flexfec) entries are kept after the media
 * codecs so packet-loss recovery remains available on lossy long-distance links.
 */
export function orderVideoCodecs<T extends CodecCapability>(caps: T[], pref: CodecPreference): T[] {
  const h264 = caps.filter((c) => /video\/h264/i.test(c.mimeType))
  const hevc = caps.filter((c) => /video\/h265/i.test(c.mimeType))
  const byProfile = (prefixes: string[]) => {
    const out: T[] = []
    for (const p of prefixes) for (const c of h264) if (h264Profile(c).startsWith(p) && !out.includes(c)) out.push(c)
    for (const c of h264) if (!out.includes(c)) out.push(c)
    return out
  }
  let media: T[]
  switch (pref) {
    case 'h264-high':
      media = byProfile(['64', '4d', '42'])
      break
    case 'h264-baseline':
      media = byProfile(['42', '4d', '64'])
      break
    case 'hevc':
      media = [...hevc, ...byProfile(['4d', '42', '64'])]
      break
    case 'h264-main':
    case 'auto':
    default:
      // Main profile first: the order proven by public xHome clients.
      media = byProfile(['4d', '42', '64'])
  }
  const resilience = caps.filter((c) => /video\/(rtx|red|ulpfec|flexfec-03)/i.test(c.mimeType))
  return [...media, ...resilience]
}

/** Inserts or replaces `b=AS:<kbps>` in the given media section. Advisory receive-bitrate ceiling. */
export function setMediaBitrate(sdp: string, media: 'video' | 'audio', kbps: number): string {
  const eol = sdp.includes('\r\n') ? '\r\n' : '\n'
  const lines = sdp.split(/\r?\n/)
  let inMedia = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line.startsWith('m=')) {
      if (inMedia) {
        lines.splice(i, 0, `b=AS:${kbps}`)
        return lines.join(eol)
      }
      inMedia = line.startsWith(`m=${media}`)
      continue
    }
    if (!inMedia) continue
    if (line.startsWith('b=AS:')) {
      lines[i] = `b=AS:${kbps}`
      return lines.join(eol)
    }
    if (!line.startsWith('i=') && !line.startsWith('c=')) {
      lines.splice(i, 0, `b=AS:${kbps}`)
      return lines.join(eol)
    }
  }
  if (inMedia) {
    const last = lines[lines.length - 1] === '' ? lines.length - 1 : lines.length
    lines.splice(last, 0, `b=AS:${kbps}`)
  }
  return lines.join(eol)
}

/**
 * Raises the H.264 level this client advertises for RECEIVING video. Chromium offers level 3.1
 * (e.g. profile-level-id=4d001f), which by the H.264 rules caps a sender at 1280x720@30. With
 * level-asymmetry-allowed=1 (RFC 6184 §8.2.2) the receive level may be declared independently, so
 * declaring level 4.2 (0x2a, 1080p60) is valid when the local decoder supports it, as every
 * hardware decoder NEXUS targets does. Only levels below the target are changed.
 */
export function raiseH264ReceiveLevel(sdp: string, levelHex = '2a'): string {
  const target = parseInt(levelHex, 16)
  return sdp.replace(/(a=fmtp:\d+ [^\r\n]*profile-level-id=)([0-9a-fA-F]{4})([0-9a-fA-F]{2})/g, (m, pre: string, pc: string, lvl: string) =>
    parseInt(lvl, 16) < target ? `${pre}${pc}${levelHex}` : m
  )
}

/** H.264 profile-level-ids listed in an SDP (for diagnostics). */
export function h264ProfileLevels(sdp: string): string[] {
  return [...sdp.matchAll(/profile-level-id=([0-9a-fA-F]{6})/g)].map((m) => m[1].toLowerCase())
}

/** Requests stereo Opus from the console. */
export function enableOpusStereo(sdp: string): string {
  return sdp.replace(/(a=fmtp:\d+ [^\r\n]*useinbandfec=1)(?![^\r\n]*stereo=1)/g, '$1;stereo=1')
}

/** Extracts the negotiated video codec from the answer (first payload of m=video). */
export function negotiatedVideoCodec(sdp: string): string {
  const m = /m=video \d+ [A-Z/]+ (\d+)/.exec(sdp)
  if (!m) return 'unknown'
  const pt = m[1]
  const rtpmap = new RegExp(`a=rtpmap:${pt} ([^/\\r\\n]+)`).exec(sdp)?.[1] ?? 'unknown'
  const fmtp = new RegExp(`a=fmtp:${pt} ([^\\r\\n]+)`).exec(sdp)?.[1] ?? ''
  const prof = /profile-level-id=([0-9a-f]{6})/i.exec(fmtp)?.[1]
  return prof ? `${rtpmap} ${describeH264Profile(prof)}` : rtpmap
}

export function describeH264Profile(profileLevelId: string): string {
  const p = profileLevelId.slice(0, 2).toLowerCase()
  const level = parseInt(profileLevelId.slice(4, 6), 16) / 10
  const name = p === '64' ? 'High' : p === '4d' ? 'Main' : p === '42' ? 'Baseline' : `0x${p}`
  return `${name} L${level}`
}

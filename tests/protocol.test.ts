import { describe, expect, it } from 'vitest'
import {
  ButtonBit,
  decodeInputReport,
  decodeServerInput,
  encodeClientMetadata,
  encodeInputReport,
  GAMEPAD_FRAME_SIZE,
  HEADER_SIZE,
  METADATA_FRAME_SIZE,
  ReportType,
  axisToInt16,
  triggerToUint16
} from '../src/engine/protocol/inputPacket'
import { expandIPv6, parseCandidate, parseTeredo, processRemoteCandidates, serializeLocalCandidates } from '../src/engine/protocol/ice'
import { describeH264Profile, enableOpusStereo, h264ProfileLevels, negotiatedVideoCodec, orderVideoCodecs, raiseH264ReceiveLevel, setMediaBitrate } from '../src/engine/protocol/sdp'
import { clientConfiguration, control, handshake, parseChannelMessage, transactionComplete } from '../src/engine/protocol/messages'

describe('input packet codec', () => {
  it('encodes the 15-byte client metadata report', () => {
    const buf = encodeClientMetadata(7, 1, 1234.5)
    const v = new DataView(buf)
    expect(buf.byteLength).toBe(15)
    expect(v.getUint16(0, true)).toBe(ReportType.ClientMetadata)
    expect(v.getUint32(2, true)).toBe(7)
    expect(v.getFloat64(6, true)).toBe(1234.5)
    expect(v.getUint8(14)).toBe(1)
  })

  it('encodes gamepad frames as 23 bytes each with the documented field layout', () => {
    const state = { index: 1, buttons: ButtonBit.A | ButtonBit.DPadLeft | ButtonBit.RightThumb, lx: 1, ly: -1, rx: 0.5, ry: -0.25, lt: 1, rt: 0.5 }
    const buf = encodeInputReport(42, 10, [state])
    expect(buf.byteLength).toBe(HEADER_SIZE + 1 + GAMEPAD_FRAME_SIZE)
    const v = new DataView(buf)
    expect(v.getUint16(0, true)).toBe(ReportType.Gamepad)
    expect(v.getUint8(14)).toBe(1) // count
    expect(v.getUint8(15)).toBe(1) // gamepad index
    expect(v.getUint16(16, true)).toBe(16 | 1024 | 32768)
    expect(v.getInt16(18, true)).toBe(32767)
    expect(v.getInt16(20, true)).toBe(-32767)
    expect(v.getInt16(22, true)).toBe(16384)
    expect(v.getInt16(24, true)).toBe(-8192)
    expect(v.getUint16(26, true)).toBe(65535)
    expect(v.getUint16(28, true)).toBe(32768)
    expect(v.getUint32(30, true)).toBe(1)
    expect(v.getUint32(34, true)).toBe(1)
  })

  it('round-trips multiple gamepads and metadata frames', () => {
    const pads = [0, 1, 2, 3].map((i) => ({ index: i, buttons: 1 << (i + 4), lx: i / 4, ly: -i / 4, rx: 0, ry: 0, lt: 0, rt: i / 3 }))
    const meta = [{ serverDataKey: 99, firstFramePacketArrivalTimeMs: 1, frameSubmittedTimeMs: 2, frameDecodedTimeMs: 3, frameRenderedTimeMs: 4 }]
    const buf = encodeInputReport(1, 2, pads, meta, 5)
    expect(buf.byteLength).toBe(HEADER_SIZE + 1 + METADATA_FRAME_SIZE + 1 + 4 * GAMEPAD_FRAME_SIZE)
    const d = decodeInputReport(buf)
    expect(d.type).toBe(ReportType.Metadata | ReportType.Gamepad)
    expect(d.metadataCount).toBe(1)
    expect(d.gamepads).toHaveLength(4)
    d.gamepads.forEach((g, i) => {
      expect(g.index).toBe(i)
      expect(g.buttons).toBe(pads[i].buttons)
      expect(g.lx).toBeCloseTo(pads[i].lx, 3)
      expect(g.ly).toBeCloseTo(pads[i].ly, 3)
      expect(g.rt).toBeCloseTo(pads[i].rt, 3)
    })
  })

  it('clamps and sanitizes axis and trigger values', () => {
    expect(axisToInt16(5)).toBe(32767)
    expect(axisToInt16(-5)).toBe(-32767)
    expect(axisToInt16(NaN)).toBe(0)
    expect(triggerToUint16(-1)).toBe(0)
    expect(triggerToUint16(NaN)).toBe(0)
    expect(triggerToUint16(2)).toBe(65535)
  })

  it('decodes console vibration and server metadata reports', () => {
    const vib = new DataView(new ArrayBuffer(13))
    vib.setUint8(0, ReportType.Vibration)
    vib.setUint8(3, 2)
    vib.setUint8(4, 100)
    vib.setUint8(5, 50)
    vib.setUint8(6, 25)
    vib.setUint8(7, 0)
    vib.setUint16(8, 300, true)
    vib.setUint16(10, 10, true)
    vib.setUint8(12, 1)
    const m = decodeServerInput(vib.buffer)
    expect(m.kind).toBe('vibration')
    if (m.kind === 'vibration') expect(m.report).toEqual({ gamepadIndex: 2, leftMotor: 1, rightMotor: 0.5, leftTrigger: 0.25, rightTrigger: 0, durationMs: 300, delayMs: 10, repeat: 1 })

    const meta = new DataView(new ArrayBuffer(10))
    meta.setUint8(0, ReportType.ServerMetadata)
    meta.setUint32(2, 1080, true)
    meta.setUint32(6, 1920, true)
    expect(decodeServerInput(meta.buffer)).toEqual({ kind: 'server-metadata', width: 1920, height: 1080 })
    expect(decodeServerInput(new ArrayBuffer(1)).kind).toBe('unknown')
  })
})

describe('ICE / Teredo', () => {
  it('decodes the RFC 4380 Teredo example address', () => {
    // RFC 4380 section 4: client 192.0.2.45, port 40000
    expect(parseTeredo('2001:0000:4136:e378:8000:63bf:3fff:fdd2')).toEqual({ ipv4: '192.0.2.45', port: 40000 })
    expect(parseTeredo('2001:0:4136:e378:8000:63bf:3fff:fdd2')).toEqual({ ipv4: '192.0.2.45', port: 40000 })
    expect(parseTeredo('2400:cb00::1')).toBeNull()
  })

  it('expands compressed IPv6', () => {
    expect(expandIPv6('2001:0:4136::1')).toBe('2001:0000:4136:0000:0000:0000:0000:0001')
    expect(expandIPv6('::1')).toBe('0000:0000:0000:0000:0000:0000:0000:0001')
    expect(expandIPv6('not-an-ip')).toBeNull()
  })

  it('adds IPv4 candidates derived from Teredo, orders IPv4 first and drops end-of-candidates', () => {
    const remote = [
      { candidate: 'a=candidate:1 1 UDP 100 2001:0:4136:e378:8000:63bf:3fff:fdd2 1234 typ host', sdpMid: '0', sdpMLineIndex: 0 },
      { candidate: 'a=candidate:2 1 UDP 50 203.0.113.9 3074 typ srflx raddr 0.0.0.0 rport 0', sdpMid: '0', sdpMLineIndex: 0 },
      { candidate: 'a=end-of-candidates' }
    ]
    const out = processRemoteCandidates(remote, false)
    const ips = out.map((c) => parseCandidate(c.candidate!)!.ip)
    expect(ips).toEqual(['192.0.2.45', '192.0.2.45', '203.0.113.9', '2001:0:4136:e378:8000:63bf:3fff:fdd2'])
    expect(out.map((c) => parseCandidate(c.candidate!)!.port).slice(0, 2)).toEqual([40000, 9002])
    expect(out.every((c) => c.sdpMid === '0' && c.sdpMLineIndex === 0)).toBe(true)
    const v6first = processRemoteCandidates(remote, true)
    expect(parseCandidate(v6first[0].candidate!)!.ip).toContain(':')
  })

  it('serializes local candidates in RTCIceCandidate.toJSON shape', () => {
    const s = serializeLocalCandidates([{ candidate: 'candidate:1 1 udp 2122260223 192.168.1.5 50000 typ host', sdpMid: '0', sdpMLineIndex: 0, usernameFragment: 'abcd' }])
    expect(s).toEqual([{ candidate: 'candidate:1 1 udp 2122260223 192.168.1.5 50000 typ host', sdpMid: '0', sdpMLineIndex: 0, usernameFragment: 'abcd' }])
  })
})

const CRLF = String.fromCharCode(13, 10)

describe('SDP helpers', () => {
  const caps = [
    { mimeType: 'video/VP8' },
    { mimeType: 'video/rtx' },
    { mimeType: 'video/H264', sdpFmtpLine: 'level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f' },
    { mimeType: 'video/H264', sdpFmtpLine: 'level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=4d001f' },
    { mimeType: 'video/H264', sdpFmtpLine: 'level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=640034' },
    { mimeType: 'video/H265' },
    { mimeType: 'video/ulpfec' }
  ]

  it('orders H.264 Main first by default and keeps resilience codecs', () => {
    const o = orderVideoCodecs(caps, 'auto')
    expect(o[0].sdpFmtpLine).toContain('4d001f')
    expect(o.map((c) => c.mimeType)).not.toContain('video/VP8')
    expect(o.map((c) => c.mimeType)).toContain('video/rtx')
    expect(o.map((c) => c.mimeType)).toContain('video/ulpfec')
    expect(o.map((c) => c.mimeType)).not.toContain('video/H265')
  })

  it('honours High, Baseline and HEVC preferences', () => {
    expect(orderVideoCodecs(caps, 'h264-high')[0].sdpFmtpLine).toContain('640034')
    expect(orderVideoCodecs(caps, 'h264-baseline')[0].sdpFmtpLine).toContain('42e01f')
    expect(orderVideoCodecs(caps, 'hevc')[0].mimeType).toBe('video/H265')
    // Without HEVC support, HEVC preference falls back to H.264.
    expect(orderVideoCodecs(caps.filter((c) => c.mimeType !== 'video/H265'), 'hevc')[0].mimeType).toBe('video/H264')
  })

  const sdp = ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 'm=audio 9 UDP/TLS/RTP/SAVPF 111', 'c=IN IP4 0.0.0.0', 'a=fmtp:111 minptime=10;useinbandfec=1', 'm=video 9 UDP/TLS/RTP/SAVPF 102', 'c=IN IP4 0.0.0.0', 'a=rtpmap:102 H264/90000', 'a=fmtp:102 profile-level-id=4d001f', ''].join('\r\n')

  it('inserts and replaces b=AS in the video section only', () => {
    const once = setMediaBitrate(sdp, 'video', 20000)
    const lines = once.split('\r\n')
    const vIdx = lines.findIndex((l) => l.startsWith('m=video'))
    expect(lines[vIdx + 2]).toBe('b=AS:20000')
    expect(lines.filter((l) => l.startsWith('b=AS')).length).toBe(1)
    const twice = setMediaBitrate(once, 'video', 30000)
    expect(twice).toContain('b=AS:30000')
    expect(twice).not.toContain('b=AS:20000')
    expect(twice.includes('\r\n')).toBe(true)
  })

  it('enables Opus stereo idempotently', () => {
    const s1 = enableOpusStereo(sdp)
    expect(s1).toContain('useinbandfec=1;stereo=1')
    expect(enableOpusStereo(s1)).toBe(s1)
  })

  it('raises only H.264 receive levels below 4.2 and leaves everything else intact', () => {
    const offer = [
      'm=video 9 UDP/TLS/RTP/SAVPF 102 104 106 108',
      'a=fmtp:102 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=4d001f',
      'a=fmtp:104 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f',
      'a=fmtp:106 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=640034',
      'a=fmtp:108 apt=102',
      ''
    ].join(CRLF)
    const raised = raiseH264ReceiveLevel(offer)
    expect(h264ProfileLevels(raised)).toEqual(['4d002a', '42e02a', '640034'])
    expect(raised).toContain('a=fmtp:108 apt=102')
    expect(raised.split(CRLF).length).toBe(offer.split(CRLF).length)
    expect(raiseH264ReceiveLevel(raised)).toBe(raised) // idempotent
    expect(describeH264Profile('4d002a')).toBe('Main L4.2')
  })

  it('extracts the negotiated codec', () => {
    expect(negotiatedVideoCodec(sdp)).toBe('H264 Main L3.1')
    expect(describeH264Profile('640034')).toBe('High L5.2')
  })
})

describe('message channel envelopes', () => {
  it('builds handshake, messages and control requests', () => {
    expect(JSON.parse(handshake())).toMatchObject({ type: 'Handshake', version: 'messageV1', cv: '0' })
    const cfg = clientConfiguration(1920, 1080, 'id').map((m) => JSON.parse(m))
    expect(cfg.map((m) => m.target)).toContain('/streaming/characteristics/dimensionschanged')
    const dims = JSON.parse(cfg.find((m) => m.target.endsWith('dimensionschanged')).content)
    expect(dims).toMatchObject({ horizontal: 1920, vertical: 1080, preferredWidth: 1920 })
    expect(JSON.parse(control.gamepad(2, true))).toEqual({ message: 'gamepadChanged', gamepadIndex: 2, wasAdded: true })
    expect(JSON.parse(control.keyframe())).toEqual({ message: 'videoKeyframeRequested', ifrRequested: true })
    expect(JSON.parse(transactionComplete('x', { Result: 1 }))).toEqual({ type: 'TransactionComplete', content: '{"Result":1}', id: 'x', cv: '' })
  })

  it('parses string and binary channel messages and rejects junk', () => {
    expect(parseChannelMessage('{"type":"HandshakeAck"}')?.type).toBe('HandshakeAck')
    expect(parseChannelMessage(new TextEncoder().encode('{"type":"Message"}').buffer)?.type).toBe('Message')
    expect(parseChannelMessage('not json')).toBeNull()
  })
})

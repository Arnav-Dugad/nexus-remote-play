import type { SignalingTransport } from '../../../engine/streamSession'
import type { RemoteIceCandidate } from '../../../shared/types'
import { decodeInputReport } from '../../../engine/protocol/inputPacket'

/**
 * Development demo only (NEXUS_DEMO=1 in an unpackaged build): a "console" that lives in this page.
 * It answers the client's offer with a second RTCPeerConnection that sends an animated test scene
 * and a soft tone, so every in-stream screen (toolbar, panels, overlay, captures, controller menu)
 * can be exercised without an Xbox. Packaged builds never select it (app.info().demo is false).
 */
export function createLoopbackTransport(): SignalingTransport {
  let pc: RTCPeerConnection | null = null
  let stopScene: (() => void) | null = null
  const consoleCandidates: RTCIceCandidate[] = []
  let gathered: Promise<void> = Promise.resolve()

  const scene = () => {
    const c = document.createElement('canvas')
    c.width = 1280
    c.height = 720
    const g = c.getContext('2d')!
    let raf = 0
    const t0 = performance.now()
    const draw = () => {
      const t = (performance.now() - t0) / 1000
      const grad = g.createLinearGradient(0, 0, 1280, 720)
      grad.addColorStop(0, `hsl(${(t * 12) % 360}, 45%, 18%)`)
      grad.addColorStop(1, `hsl(${(t * 12 + 140) % 360}, 50%, 10%)`)
      g.fillStyle = grad
      g.fillRect(0, 0, 1280, 720)
      for (let i = 0; i < 7; i++) {
        const x = 640 + Math.cos(t * (0.4 + i * 0.13) + i) * (220 + i * 40)
        const y = 360 + Math.sin(t * (0.5 + i * 0.11) + i * 2) * (120 + i * 18)
        g.beginPath()
        g.arc(x, y, 26 + i * 6, 0, Math.PI * 2)
        g.fillStyle = `hsla(${(i * 50 + t * 30) % 360}, 70%, 60%, 0.55)`
        g.fill()
      }
      g.fillStyle = 'rgba(255,255,255,0.85)'
      g.font = '700 44px Segoe UI, sans-serif'
      g.fillText('DEMO STREAM', 60, 640)
      g.font = '400 22px Segoe UI, sans-serif'
      g.fillText(`Loopback test scene · ${t.toFixed(1)} s`, 62, 676)
      raf = requestAnimationFrame(draw)
    }
    draw()
    const video = c.captureStream(60).getVideoTracks()[0]
    const ac = new AudioContext()
    const osc = ac.createOscillator()
    const gain = ac.createGain()
    osc.frequency.value = 220
    gain.gain.value = 0.02
    const dst = ac.createMediaStreamDestination()
    osc.connect(gain).connect(dst)
    osc.start()
    const audio = dst.stream.getAudioTracks()[0]
    stopScene = () => {
      cancelAnimationFrame(raf)
      video.stop()
      audio.stop()
      void ac.close()
    }
    return { video, audio }
  }

  return {
    start: async () => ({ sessionId: 'loopback', sessionPath: '' }),
    waitProvisioned: async () => {
      await new Promise((r) => setTimeout(r, 500))
      return 'Provisioned'
    },
    exchangeSdp: async (_id, offer) => {
      pc = new RTCPeerConnection()
      const { video, audio } = scene()
      pc.ondatachannel = (e) => {
        const dc = e.channel
        if (dc.label === 'input') {
          // Like a console: read the controller reports, kept for development checks.
          dc.binaryType = 'arraybuffer'
          const seen: number[] = ((window as unknown as { __loopbackButtons: number[] }).__loopbackButtons = [])
          // Like a console: report the size it renders at (server metadata, type 16). The scene is
          // 720p; __loopbackLowStart makes it claim 1080p, i.e. a console that started a stream low.
          dc.onopen = () => {
            const meta = new DataView(new ArrayBuffer(10))
            meta.setUint8(0, 16)
            meta.setUint32(2, (window as unknown as { __loopbackLowStart?: boolean }).__loopbackLowStart ? 1080 : 720, true)
            meta.setUint32(6, (window as unknown as { __loopbackLowStart?: boolean }).__loopbackLowStart ? 1920 : 1280, true)
            if (dc.readyState === 'open') dc.send(meta.buffer)
          }
          dc.onmessage = (m) => {
            try {
              const r = decodeInputReport(m.data as ArrayBuffer)
              const b = r.gamepads.find((g) => g.index === 0)?.buttons
              if (b !== undefined && seen[seen.length - 1] !== b) seen.push(b)
            } catch {
              /* metadata-only report */
            }
          }
          return
        }
        if (dc.label !== 'message') return
        // Like a console: acknowledge the client's handshake, then report what is being played.
        dc.onmessage = (m) => {
          try {
            if (JSON.parse(String(m.data))?.type === 'Handshake') dc.send(JSON.stringify({ type: 'HandshakeAck', version: '1.0' }))
          } catch {
            /* not JSON */
          }
        }
        dc.onopen = () =>
          setTimeout(() => {
            if (dc.readyState === 'open') dc.send(JSON.stringify({ type: 'Message', target: '/streaming/systemUi/titleinfo', content: JSON.stringify({ titleId: '1000', name: 'Demo Racer' }) }))
          }, 800)
      }
      gathered = new Promise<void>((resolve) => {
        const t = setTimeout(resolve, 2000)
        pc!.onicecandidate = (e) => {
          if (e.candidate) consoleCandidates.push(e.candidate)
          else {
            clearTimeout(t)
            resolve()
          }
        }
      })
      await pc.setRemoteDescription({ type: 'offer', sdp: offer })
      for (const tr of pc.getTransceivers()) {
        const kind = tr.receiver.track.kind
        if (kind === 'video') {
          await tr.sender.replaceTrack(video)
          tr.direction = 'sendonly'
        } else if (kind === 'audio') {
          await tr.sender.replaceTrack(audio)
          tr.direction = 'sendrecv'
        }
      }
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      return { sdp: pc.localDescription?.sdp ?? answer.sdp ?? '' }
    },
    exchangeIce: async (_id, candidates: RemoteIceCandidate[]) => {
      for (const c of candidates) {
        const line = c.candidate.replace(/^a=/, '')
        await pc?.addIceCandidate({ candidate: line, sdpMid: c.sdpMid ?? '0', sdpMLineIndex: typeof c.sdpMLineIndex === 'number' ? c.sdpMLineIndex : 0 }).catch(() => undefined)
      }
      await gathered
      return consoleCandidates.map((c) => ({ candidate: `a=${c.candidate}`, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex }))
    },
    keepalive: async () => undefined,
    stop: async () => {
      stopScene?.()
      stopScene = null
      pc?.close()
      pc = null
      consoleCandidates.length = 0
    }
  }
}

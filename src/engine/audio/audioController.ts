import type { AudioSettings } from '../../shared/types'

/**
 * Stream audio playback.
 *
 * WebRTC decodes Opus and Chromium plays it through its WASAPI (shared-mode, low-latency) output.
 * Audio/video synchronisation is performed by WebRTC's receive-side stream synchroniser. Audio runs
 * on a separate element and thread from video, so an audio device problem never stalls the picture.
 * Exclusive-mode WASAPI is not available inside Chromium (documented in KNOWN_LIMITATIONS.md).
 */
export class AudioController {
  readonly element: HTMLAudioElement
  private cfg: AudioSettings
  private micStream: MediaStream | null = null
  private sender: RTCRtpSender | null = null
  private onDeviceChange = () => void this.ensureDevice()
  private source: MediaStream | null = null
  // Night mode graph: remote stream -> compressor -> make-up gain -> element (volume, mute and
  // output device stay on the element). Chromium only feeds remote WebRTC audio into WebAudio
  // while the stream is also attached to a media element, so a muted keep-alive element holds it.
  private night: { ctx: AudioContext; keepAlive: HTMLAudioElement } | null = null
  onWarning: ((message: string) => void) | null = null

  constructor(cfg: AudioSettings) {
    this.cfg = cfg
    this.element = document.createElement('audio')
    this.element.autoplay = true
    navigator.mediaDevices?.addEventListener('devicechange', this.onDeviceChange)
    this.apply()
  }

  setStream(stream: MediaStream): void {
    this.source = stream
    this.route()
    void this.ensureDevice()
  }

  /** Plays the source directly, or through the night-mode compressor when enabled. */
  private route(): void {
    const stream = this.source
    this.teardownNight()
    if (!stream) return
    if (this.cfg.nightMode && stream.getAudioTracks().length) {
      try {
        const ctx = new AudioContext({ latencyHint: 'interactive' })
        const keepAlive = document.createElement('audio')
        keepAlive.muted = true
        keepAlive.srcObject = stream
        void keepAlive.play().catch(() => undefined)
        const src = ctx.createMediaStreamSource(stream)
        const comp = ctx.createDynamicsCompressor()
        comp.threshold.value = -30
        comp.knee.value = 18
        comp.ratio.value = 6
        comp.attack.value = 0.004
        comp.release.value = 0.25
        const makeup = ctx.createGain()
        makeup.gain.value = 1.9
        const out = ctx.createMediaStreamDestination()
        src.connect(comp).connect(makeup).connect(out)
        this.night = { ctx, keepAlive }
        this.element.srcObject = out.stream
        void ctx.resume()
        void this.element.play().catch(() => undefined)
        return
      } catch {
        this.teardownNight()
        this.onWarning?.('Night mode is not available on this device; playing normal audio.')
      }
    }
    this.element.srcObject = stream
    void this.element.play().catch(() => undefined)
  }

  private teardownNight(): void {
    if (!this.night) return
    void this.night.ctx.close().catch(() => undefined)
    this.night.keepAlive.srcObject = null
    this.night = null
  }

  setSender(sender: RTCRtpSender | null): void {
    this.sender = sender
  }

  configure(cfg: AudioSettings): void {
    const deviceChanged = cfg.outputDeviceId !== this.cfg.outputDeviceId
    const nightChanged = cfg.nightMode !== this.cfg.nightMode
    this.cfg = cfg
    this.apply()
    if (nightChanged) this.route()
    if (deviceChanged) void this.ensureDevice()
  }

  private apply(): void {
    this.element.volume = Math.max(0, Math.min(1, this.cfg.volume))
    this.element.muted = this.cfg.muted
  }

  /** Routes to the chosen output; falls back to the system default if it disappeared (e.g. Bluetooth off). */
  private async ensureDevice(): Promise<void> {
    const el = this.element as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void>; sinkId?: string }
    if (!el.setSinkId) return
    let target = this.cfg.outputDeviceId
    if (target) {
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [])
      if (!devices.some((d) => d.kind === 'audiooutput' && d.deviceId === target)) {
        this.onWarning?.('The selected audio device is no longer available. Switched to the system default output.')
        target = ''
      }
    }
    if (el.sinkId !== target) await el.setSinkId(target).catch(() => this.onWarning?.('Could not switch audio output device.'))
  }

  /** Experimental: sends microphone audio on the session's audio transceiver. */
  async setMicrophone(on: boolean, deviceId = ''): Promise<boolean> {
    if (!this.sender) return false
    if (!on) {
      await this.sender.replaceTrack(null).catch(() => undefined)
      this.micStream?.getTracks().forEach((t) => t.stop())
      this.micStream = null
      return false
    }
    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }
      })
      await this.sender.replaceTrack(this.micStream.getAudioTracks()[0])
      return true
    } catch {
      this.onWarning?.('Microphone could not be started. Check Windows microphone privacy settings.')
      return false
    }
  }

  destroy(): void {
    navigator.mediaDevices?.removeEventListener('devicechange', this.onDeviceChange)
    this.micStream?.getTracks().forEach((t) => t.stop())
    this.teardownNight()
    this.source = null
    this.element.srcObject = null
    this.element.remove()
  }
}

export async function listAudioDevices(): Promise<{ outputs: MediaDeviceInfo[]; inputs: MediaDeviceInfo[] }> {
  const all = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[])
  return { outputs: all.filter((d) => d.kind === 'audiooutput'), inputs: all.filter((d) => d.kind === 'audioinput') }
}

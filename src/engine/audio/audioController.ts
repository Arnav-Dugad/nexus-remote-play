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
  onWarning: ((message: string) => void) | null = null

  constructor(cfg: AudioSettings) {
    this.cfg = cfg
    this.element = document.createElement('audio')
    this.element.autoplay = true
    navigator.mediaDevices?.addEventListener('devicechange', this.onDeviceChange)
    this.apply()
  }

  setStream(stream: MediaStream): void {
    this.element.srcObject = stream
    void this.element.play().catch(() => undefined)
    void this.ensureDevice()
  }

  setSender(sender: RTCRtpSender | null): void {
    this.sender = sender
  }

  configure(cfg: AudioSettings): void {
    const deviceChanged = cfg.outputDeviceId !== this.cfg.outputDeviceId
    this.cfg = cfg
    this.apply()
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
    this.element.srcObject = null
    this.element.remove()
  }
}

export async function listAudioDevices(): Promise<{ outputs: MediaDeviceInfo[]; inputs: MediaDeviceInfo[] }> {
  const all = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[])
  return { outputs: all.filter((d) => d.kind === 'audiooutput'), inputs: all.filter((d) => d.kind === 'audioinput') }
}

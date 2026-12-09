import type { OutputResolution, ScalingMode, StreamProfileSettings } from '../../shared/types'
import { Rolling } from '../stats/rolling'
import { BILINEAR_WGSL, CAS_WGSL, COPY_WGSL, EASU_WGSL, LANCZOS_WGSL, PREPARE_WGSL, RCAS_WGSL } from './shaders'

export interface FrameInfo {
  rtpTimestamp?: number
  receiveTime?: number
  expectedDisplayTime: number
  presentationTime: number
  processingDuration?: number
}

const OUTPUT_HEIGHT: Record<Exclude<OutputResolution, 'native'>, number> = { '1080p': 1080, '1440p': 1440, '1600p': 1600, '2160p': 2160 }

/** Computes the render target size for the given container, source aspect and output setting. */
export function computeOutputSize(
  container: { width: number; height: number; dpr: number },
  src: { width: number; height: number },
  output: OutputResolution,
  scaling: ScalingMode
): { width: number; height: number } {
  const aspect = src.width > 0 && src.height > 0 ? src.width / src.height : 16 / 9
  if (output !== 'native') {
    const h = OUTPUT_HEIGHT[output]
    return { width: Math.round(h * aspect), height: h }
  }
  const cw = Math.max(1, Math.round(container.width * container.dpr))
  const ch = Math.max(1, Math.round(container.height * container.dpr))
  if (scaling === 'stretch') return { width: cw, height: ch }
  const fitByWidth = cw / ch < aspect
  const useWidth = scaling === 'fit' ? fitByWidth : !fitByWidth
  return useWidth ? { width: cw, height: Math.round(cw / aspect) } : { width: Math.round(ch * aspect), height: ch }
}

type PassKey = 'prepare' | 'scale' | 'sharpen'

/**
 * Video presentation.
 *  - direct:   the <video> element is shown as-is (compositor/overlay path, lowest latency).
 *  - enhanced: every decoded frame is imported zero-copy into WebGPU (importExternalTexture) and run
 *              through prepare -> upscale -> sharpen passes into a canvas at the output resolution.
 * Frame timing is measured per frame with requestVideoFrameCallback; GPU cost with timestamp queries.
 */
export class VideoRenderer {
  readonly video: HTMLVideoElement
  readonly canvas: HTMLCanvasElement
  private root: HTMLDivElement
  private cfg: StreamProfileSettings
  private enhancedActive = false
  private split = -1
  private device: GPUDevice | null = null
  private ctx: GPUCanvasContext | null = null
  private format: GPUTextureFormat = 'bgra8unorm'
  private sampler: GPUSampler | null = null
  private pipelines = new Map<string, GPURenderPipeline>()
  private uniforms: Record<PassKey, GPUBuffer> | null = null
  private texA: GPUTexture | null = null
  private texB: GPUTexture | null = null
  private querySet: GPUQuerySet | null = null
  private resolveBuf: GPUBuffer | null = null
  private readBuf: GPUBuffer | null = null
  private readPending = false
  private frameNo = 0
  private gpuMs = new Rolling(30)
  private passMs: Record<PassKey, number | null> = { prepare: null, scale: null, sharpen: null }
  private r2p = new Rolling(240)
  private presentTimes: number[] = []
  private vfcHandle = 0
  private destroyed = false
  private resizeObs: ResizeObserver
  private gpuError: string | null = null
  onFrame: ((info: FrameInfo) => void) | null = null
  onGpuError: ((message: string) => void) | null = null

  constructor(container: HTMLElement, cfg: StreamProfileSettings) {
    this.cfg = cfg
    this.root = document.createElement('div')
    this.root.className = 'nx-stream-surface'
    Object.assign(this.root.style, { position: 'absolute', inset: '0', overflow: 'hidden', background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' })
    this.video = document.createElement('video')
    this.video.muted = true
    this.video.autoplay = true
    this.video.playsInline = true
    this.video.disablePictureInPicture = true
    Object.assign(this.video.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', background: '#000' })
    this.canvas = document.createElement('canvas')
    Object.assign(this.canvas.style, { position: 'absolute', display: 'none', imageRendering: 'auto' })
    this.root.append(this.video, this.canvas)
    container.append(this.root)
    this.resizeObs = new ResizeObserver(() => this.layout())
    this.resizeObs.observe(this.root)
    this.applyDirectStyle()
    this.scheduleVfc()
  }

  get element(): HTMLElement {
    return this.root
  }

  /** Attaches the incoming WebRTC video track. */
  setStream(stream: MediaStream): void {
    this.video.srcObject = stream
    void this.video.play().catch(() => undefined)
  }

  async configure(cfg: StreamProfileSettings): Promise<void> {
    this.cfg = cfg
    if (cfg.renderMode === 'enhanced') {
      const ok = await this.initGpu()
      this.enhancedActive = ok
    } else {
      this.enhancedActive = false
    }
    this.applyDirectStyle()
    this.layout()
  }

  /** Before/after comparison: fraction 0..1 of the width shown unprocessed, or -1 to disable. */
  /** The settings being drawn with (development checks). */
  currentConfig(): Readonly<StreamProfileSettings> {
    return this.cfg
  }

  setCompareSplit(split: number): void {
    this.split = split
  }

  isEnhanced(): boolean {
    return this.enhancedActive
  }

  lastGpuError(): string | null {
    return this.gpuError
  }

  private applyDirectStyle(): void {
    const fitMap: Record<ScalingMode, string> = { fit: 'contain', fill: 'cover', stretch: 'fill' }
    this.video.style.objectFit = fitMap[this.cfg.scalingMode]
    const c = this.cfg
    const filters: string[] = []
    if (!this.enhancedActive) {
      if (c.brightness !== 0) filters.push(`brightness(${(1 + c.brightness).toFixed(3)})`)
      if (c.contrast !== 1) filters.push(`contrast(${c.contrast.toFixed(3)})`)
      if (c.saturation !== 1) filters.push(`saturate(${c.saturation.toFixed(3)})`)
    }
    // CSS filters are GPU-composited but can prevent hardware overlay promotion; only set when used.
    this.video.style.filter = filters.join(' ')
    this.canvas.style.display = this.enhancedActive ? 'block' : 'none'
    this.video.style.visibility = 'visible'
  }

  private layout(): void {
    if (!this.enhancedActive || !this.device) return
    const rect = this.root.getBoundingClientRect()
    const vw = this.video.videoWidth || 1920
    const vh = this.video.videoHeight || 1080
    const out = computeOutputSize({ width: rect.width, height: rect.height, dpr: window.devicePixelRatio || 1 }, { width: vw, height: vh }, this.cfg.outputResolution, this.cfg.scalingMode)
    if (this.canvas.width !== out.width || this.canvas.height !== out.height) {
      this.canvas.width = out.width
      this.canvas.height = out.height
      this.texB?.destroy()
      this.texB = null
    }
    // CSS size: place the render target in the container according to the scaling mode.
    const aspect = out.width / out.height
    const boxAspect = rect.width / Math.max(1, rect.height)
    let w = rect.width
    let h = rect.height
    if (this.cfg.scalingMode === 'fit') {
      if (boxAspect > aspect) w = h * aspect
      else h = w / aspect
    } else if (this.cfg.scalingMode === 'fill') {
      if (boxAspect > aspect) h = w / aspect
      else w = h * aspect
    }
    Object.assign(this.canvas.style, { width: `${w}px`, height: `${h}px`, left: `${(rect.width - w) / 2}px`, top: `${(rect.height - h) / 2}px` })
  }

  private gpuInit: Promise<boolean> | null = null

  /** Single-flight: concurrent configure() calls must share one GPU device. */
  private initGpu(): Promise<boolean> {
    if (this.device) return Promise.resolve(true)
    if (!this.gpuInit) {
      this.gpuInit = this.createGpu().then((ok) => {
        if (!ok) this.gpuInit = null
        return ok
      })
    }
    return this.gpuInit
  }

  private async createGpu(): Promise<boolean> {
    try {
      const device = await sharedDevice()
      // Torn down while the device was being prepared: nothing of ours to release yet.
      if (this.destroyed) return false
      const features = device.features.has('timestamp-query') ? ['timestamp-query'] : []
      device.lost.then((info) => {
        if (this.destroyed) return
        this.gpuError = `GPU device lost: ${info.message || info.reason}`
        this.device = null
        this.gpuInit = null
        this.texA = null
        this.texB = null
        this.enhancedActive = false
        this.pipelines.clear()
        this.applyDirectStyle()
        this.onGpuError?.(this.gpuError)
      })
      device.addEventListener('uncapturederror', this.onUncaptured)
      this.device = device
      this.ctx = this.canvas.getContext('webgpu')
      if (!this.ctx) throw new Error('Canvas WebGPU context unavailable')
      this.format = navigator.gpu.getPreferredCanvasFormat()
      this.ctx.configure({ device, format: this.format, alphaMode: 'opaque' })
      this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' })
      const mk = () => device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
      this.uniforms = { prepare: mk(), scale: mk(), sharpen: mk() }
      if (features.length) {
        this.querySet = device.createQuerySet({ type: 'timestamp', count: 6 })
        this.resolveBuf = device.createBuffer({ size: 48, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC })
        this.readBuf = device.createBuffer({ size: 48, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST })
      }
      this.gpuError = null
      return true
    } catch (e) {
      this.gpuError = `Enhanced rendering unavailable (${(e as Error).message}); using direct presentation.`
      this.onGpuError?.(this.gpuError)
      return false
    }
  }

  private pipeline(key: string, code: string, format: GPUTextureFormat): GPURenderPipeline {
    const id = `${key}:${format}`
    let p = this.pipelines.get(id)
    if (p) return p
    const device = this.device!
    const module = device.createShaderModule({ code })
    p = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format }] },
      primitive: { topology: 'triangle-list' }
    })
    this.pipelines.set(id, p)
    return p
  }

  private ensureTex(cur: GPUTexture | null, w: number, h: number): GPUTexture {
    if (cur && cur.width === w && cur.height === h) return cur
    cur?.destroy()
    return this.device!.createTexture({ size: [w, h], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING })
  }

  private writeParams(buf: GPUBuffer, src: [number, number], dst: [number, number], flags: number): void {
    const c = this.cfg
    const ab = new ArrayBuffer(64)
    const f = new Float32Array(ab)
    const u = new Uint32Array(ab)
    f[0] = src[0]
    f[1] = src[1]
    f[2] = dst[0]
    f[3] = dst[1]
    f[4] = c.brightness
    f[5] = c.contrast
    f[6] = c.saturation
    f[7] = c.gamma
    f[8] = c.sharpness
    f[9] = c.debandStrength
    f[10] = c.artifactStrength
    f[11] = this.split
    u[12] = flags
    u[13] = this.frameNo
    this.device!.queue.writeBuffer(buf, 0, ab)
  }

  private renderEnhanced(): void {
    const device = this.device
    if (!device || !this.ctx || !this.uniforms || this.video.readyState < 2) return
    const sw = this.video.videoWidth
    const sh = this.video.videoHeight
    if (!sw || !sh) return
    const dw = this.canvas.width
    const dh = this.canvas.height
    if (dw <= 1 || dh <= 1) return
    let ext: GPUExternalTexture
    try {
      ext = device.importExternalTexture({ source: this.video })
    } catch {
      return
    }
    this.frameNo++
    const c = this.cfg
    const compare = this.split >= 0 ? 8 : 0
    const prepFlags = (c.colorRange === 'expand-limited' ? 1 : 0) | (c.deband ? 2 : 0) | (c.artifactReduction ? 4 : 0)
    const sharpen = c.sharpen !== 'none' && c.sharpness > 0
    this.texA = this.ensureTex(this.texA, sw, sh)
    if (sharpen) this.texB = this.ensureTex(this.texB, dw, dh)

    this.writeParams(this.uniforms.prepare, [sw, sh], [sw, sh], prepFlags)
    this.writeParams(this.uniforms.scale, [sw, sh], [dw, dh], sharpen ? 0 : compare)
    this.writeParams(this.uniforms.sharpen, [dw, dh], [dw, dh], compare)

    const enc = device.createCommandEncoder()
    const ts = (i: number): GPURenderPassTimestampWrites | undefined =>
      this.querySet ? { querySet: this.querySet, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 } : undefined
    const pass = (view: GPUTextureView, pipeline: GPURenderPipeline, entries: GPUBindGroupEntry[], idx: number) => {
      const bg = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries })
      const rp = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }], timestampWrites: ts(idx) })
      rp.setPipeline(pipeline)
      rp.setBindGroup(0, bg)
      rp.draw(3)
      rp.end()
    }

    const prep = this.pipeline('prepare', PREPARE_WGSL, 'rgba8unorm')
    pass(this.texA.createView(), prep, [
      { binding: 0, resource: ext },
      { binding: 1, resource: this.sampler! },
      { binding: 2, resource: { buffer: this.uniforms.prepare } }
    ], 0)

    const scaleCode = c.upscaler === 'fsr1' && (dw > sw || dh > sh) ? EASU_WGSL : c.upscaler === 'lanczos' ? LANCZOS_WGSL : BILINEAR_WGSL
    const scaleKey = scaleCode === EASU_WGSL ? 'easu' : scaleCode === LANCZOS_WGSL ? 'lanczos' : 'bilinear'
    const canvasView = this.ctx.getCurrentTexture().createView()
    const scaleTarget = sharpen ? this.texB!.createView() : canvasView
    const scalePipe = this.pipeline(scaleKey, scaleCode, sharpen ? 'rgba8unorm' : this.format)
    pass(scaleTarget, scalePipe, [
      { binding: 0, resource: this.texA.createView() },
      { binding: 1, resource: this.sampler! },
      { binding: 2, resource: { buffer: this.uniforms.scale } },
      { binding: 3, resource: ext }
    ], 1)

    if (sharpen) {
      const code = c.sharpen === 'cas' ? CAS_WGSL : c.sharpen === 'rcas' ? RCAS_WGSL : COPY_WGSL
      const sp = this.pipeline(c.sharpen, code, this.format)
      pass(canvasView, sp, [
        { binding: 0, resource: this.texB!.createView() },
        { binding: 1, resource: this.sampler! },
        { binding: 2, resource: { buffer: this.uniforms.sharpen } },
        { binding: 3, resource: ext }
      ], 2)
    }

    const doRead = this.querySet && this.resolveBuf && this.readBuf && !this.readPending && this.frameNo % 10 === 0
    if (doRead) {
      enc.resolveQuerySet(this.querySet!, 0, sharpen ? 6 : 4, this.resolveBuf!, 0)
      enc.copyBufferToBuffer(this.resolveBuf!, 0, this.readBuf!, 0, 48)
    }
    device.queue.submit([enc.finish()])
    if (doRead) {
      this.readPending = true
      const buf = this.readBuf!
      buf
        .mapAsync(GPUMapMode.READ)
        .then(() => {
          const t = new BigInt64Array(buf.getMappedRange().slice(0))
          buf.unmap()
          const ms = (i: number) => {
            const d = Number(t[i * 2 + 1] - t[i * 2]) / 1e6
            return d >= 0 && d < 1000 ? d : null
          }
          this.passMs = { prepare: ms(0), scale: ms(1), sharpen: sharpen ? ms(2) : null }
          const total = (this.passMs.prepare ?? 0) + (this.passMs.scale ?? 0) + (this.passMs.sharpen ?? 0)
          this.gpuMs.push(total)
        })
        .catch(() => undefined)
        .finally(() => {
          this.readPending = false
        })
    }
  }

  private scheduleVfc(): void {
    if (this.destroyed) return
    this.vfcHandle = this.video.requestVideoFrameCallback((now, meta) => {
      if (this.enhancedActive) this.renderEnhanced()
      const m = meta as VideoFrameCallbackMetadata & { receiveTime?: number; rtpTimestamp?: number }
      if (typeof m.receiveTime === 'number' && m.receiveTime > 0) this.r2p.push(m.expectedDisplayTime - m.receiveTime)
      this.presentTimes.push(now)
      if (this.presentTimes.length > 120) this.presentTimes.shift()
      this.onFrame?.({
        rtpTimestamp: m.rtpTimestamp,
        receiveTime: m.receiveTime,
        expectedDisplayTime: m.expectedDisplayTime,
        presentationTime: m.presentationTime,
        processingDuration: m.processingDuration
      })
      this.scheduleVfc()
    })
  }

  // ----- measurements -----

  receiveToPresent(): { median: number | null; p95: number | null } {
    return { median: this.r2p.percentile(50), p95: this.r2p.percentile(95) }
  }

  renderGpuMs(): number | null {
    return this.enhancedActive ? this.gpuMs.mean() : null
  }

  passCosts(): Record<PassKey, number | null> {
    return { ...this.passMs }
  }

  /** Rate at which decoded frames were presented over the last ~2 s. */
  displayFps(): number {
    const p = this.presentTimes
    if (p.length < 2) return 0
    const span = p[p.length - 1] - p[0]
    return span > 0 ? ((p.length - 1) * 1000) / span : 0
  }

  frameIntervals(): number[] {
    const p = this.presentTimes
    return p.slice(1).map((t, i) => t - p[i])
  }

  /** PNG screenshot of what is currently shown (processed output in enhanced mode). */
  async screenshot(): Promise<string> {
    const w = this.enhancedActive ? this.canvas.width : this.video.videoWidth
    const h = this.enhancedActive ? this.canvas.height : this.video.videoHeight
    if (!w || !h) throw new Error('No video frame available yet')
    const oc = new OffscreenCanvas(w, h)
    const g = oc.getContext('2d')!
    if (this.enhancedActive) {
      // Render one more frame so the canvas holds valid contents for drawImage.
      this.renderEnhanced()
      g.drawImage(this.canvas, 0, 0)
    } else {
      g.drawImage(this.video, 0, 0, w, h)
    }
    const blob = await oc.convertToBlob({ type: 'image/png' })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let bin = ''
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(bin)
  }

  destroy(): void {
    this.destroyed = true
    this.video.cancelVideoFrameCallback(this.vfcHandle)
    this.resizeObs.disconnect()
    this.video.srcObject = null
    // Release every GPU resource explicitly; waiting for garbage collection keeps graphics memory
    // (the canvas surface especially) alive long after the page is gone.
    this.texA?.destroy()
    this.texB?.destroy()
    this.texA = null
    this.texB = null
    this.querySet?.destroy()
    this.resolveBuf?.destroy()
    this.readBuf?.destroy()
    if (this.uniforms) for (const b of Object.values(this.uniforms)) b.destroy()
    try {
      this.ctx?.unconfigure()
    } catch {
      /* already gone */
    }
    this.pipelines.clear()
    // The device is shared by every renderer in the app (see sharedDevice); it stays alive.
    this.device?.removeEventListener('uncapturederror', this.onUncaptured)
    this.device = null
    this.root.remove()
  }

  private onUncaptured = (ev: Event): void => {
    const msg = (ev as GPUUncapturedErrorEvent).error.message
    console.error('[renderer] WebGPU error:', msg)
    this.gpuError = msg
  }
}

let deviceP: Promise<GPUDevice> | null = null

/**
 * One WebGPU device for the whole app. Creating a device per screen made the GPU process grow by
 * tens of MB on every visit to Picture; a shared one is also ready instantly for the next stream.
 * Recreated only if the GPU loses it (driver reset, GPU switch).
 */
function sharedDevice(): Promise<GPUDevice> {
  deviceP ??= (async () => {
    if (!('gpu' in navigator)) throw new Error('WebGPU is not available')
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter) throw new Error('No WebGPU adapter')
    const features: GPUFeatureName[] = adapter.features.has('timestamp-query') ? ['timestamp-query'] : []
    const device = await adapter.requestDevice({ requiredFeatures: features })
    void device.lost.then(() => {
      deviceP = null
    })
    return device
  })().catch((e) => {
    deviceP = null
    throw e
  })
  return deviceP
}

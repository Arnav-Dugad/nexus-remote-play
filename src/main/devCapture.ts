import { app, type BrowserWindow } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

/**
 * Development-only visual check: walks the main screens and saves PNG screenshots.
 * Enabled only in unpackaged builds with NEXUS_CAPTURE=<output dir> (and normally
 * NEXUS_USERDATA=<temp dir> so the developer's real data is untouched).
 */
export async function devCapture(win: BrowserWindow, outDir: string): Promise<void> {
  if (app.isPackaged) return
  fs.mkdirSync(outDir, { recursive: true })
  const consoleLog = path.join(outDir, 'console.log')
  fs.writeFileSync(consoleLog, '')
  win.webContents.on('console-message', (e) => fs.appendFileSync(consoleLog, `[${e.level}] ${e.message}
`))
  const only = process.env.NEXUS_CAPTURE_ONLY
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const shot = async (name: string) => {
    await wait(900)
    const img = await win.webContents.capturePage()
    fs.writeFileSync(path.join(outDir, `${name}.png`), img.toPNG())
  }
  const js = (code: string) => win.webContents.executeJavaScript(code)
  const clickText = (sel: string, text: string) =>
    js(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(e => e.textContent.trim().includes(${JSON.stringify(text)})); el && el.click(); return !!el })()`)

  await wait(1500)
  if (only === 'bench') {
    // GPU cost of the full enhancement chain at several output resolutions (1280x720 animated source).
    const results: Record<string, unknown> = {}
    for (const out of ['1080p', '1440p', '2160p']) {
      await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, activeProfileId: 'custom-bench', customProfiles: [{ id: 'custom-bench', name: 'Bench', description: '', builtIn: false, settings: { ...s.customProfiles[0]?.settings, resolution: '1080p', codec: 'auto', maxBitrateKbps: 0, jitterBufferTargetMs: null, adaptiveJitter: true, jitterBufferCeilingMs: 40, renderMode: 'enhanced', upscaler: 'fsr1', sharpen: 'rcas', sharpness: 0.5, outputResolution: '${out}', scalingMode: 'fit', colorRange: 'auto', brightness: 0, contrast: 1, saturation: 1, gamma: 1, deband: true, debandStrength: 0.4, artifactReduction: true, artifactStrength: 0.35, autoKeyframeRecovery: true, conservativeAdaptation: false } }] }))`)
      await js('location.reload()')
      await wait(1500)
      await clickText('.nav-item', 'Quality Studio')
      await wait(1500)
      await clickText('button', 'Before / after')
      const samples: string[][] = []
      for (let i = 0; i < 10; i++) {
        await wait(500)
        samples.push(await js(`[...document.querySelectorAll('.stat .value')].slice(0, 4).map(e => e.childNodes[0].textContent)`))
      }
      results[out] = samples
    }
    fs.writeFileSync(path.join(outDir, 'bench.json'), JSON.stringify(results, null, 1))
    await js(`window.nexus.settings.set({})`)
    app.quit()
    return
  }
  if (only === 'studio') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true }))`)
    await js('location.reload()')
    await wait(1500)
    await clickText('.nav-item', 'Quality Studio')
    await wait(3000)
    await shot('05-quality-studio')
    app.quit()
    return
  }
  await shot('01-onboarding')
  await clickText('button', 'Continue')
  await shot('02-onboarding-signin')
  await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true }))`)
  await js('location.reload()')
  await wait(1500)
  await shot('03-home')
  for (const [label, file] of [
    ['Consoles', '04-consoles'],
    ['Network Lab', '06-network-lab'],
    ['Settings', '07-settings']
  ]) {
    await clickText('.nav-item', label)
    await shot(file)
  }
  for (const [label, file] of [
    ['Streaming', '08-settings-streaming'],
    ['Controller', '09-settings-controller'],
    ['Graphics', '10-settings-graphics'],
    ['Updates', '11-settings-updates']
  ]) {
    await clickText('.nav-item', label)
    await shot(file)
  }
  await clickText('.nav-item', 'Quality Studio')
  await wait(2500)
  await shot('05-quality-studio')
  await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: false }))`)
  app.quit()
}

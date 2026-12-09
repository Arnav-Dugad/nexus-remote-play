import { app, BrowserWindow, clipboard, nativeImage, net } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { watchFriends } from './friendAlerts'
import { screenshotDir } from './captures'
import { IPC } from '../shared/ipc'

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

  if (only !== 'realhunter') await wait(1500)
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
  if (only === 'demo') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1' }))`)
    await js('location.reload()')
    await wait(2500)
    await shot('demo-01-home')
    await js('document.querySelector(".content").scrollTo(0, 600)')
    await shot('demo-01b-home-scrolled')
    await clickText('.tab', 'Consoles')
    await shot('demo-02-consoles')
    await clickText('.tab', 'Keyboard')
    await shot('demo-05-controls')
    await js('document.querySelector(".content").scrollTo(0, 2000)')
    await shot('demo-05b-controls-scrolled')
    seedDemoScreenshots()
    await clickText('.tab', 'Captures')
    await shot('demo-09-captures')
    await clickText('button.capture', '')
    await shot('demo-10-lightbox')
    await win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    await js(`document.querySelector('.avatar-btn')?.click()`)
    await wait(1500)
    await shot('demo-12-profile')
    await js('document.querySelector(".content").scrollTo(0, 700)')
    await shot('demo-12b-profile-scrolled')
    await clickText('.tab', 'Network')
    await shot('demo-03-network')
    await clickText('.tab', 'Settings')
    await clickText('.nav-item', 'Controller')
    await shot('demo-04-controller')
    await clickText('.nav-item', 'Streaming')
    await shot('demo-06-settings-streaming')
    await win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['control'] })
    await shot('demo-07-palette')
    await win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    await js(`window.dispatchEvent(new Event('nx-shortcuts'))`)
    await shot('demo-11-shortcuts')
    await clickText('button', 'Done')
    await clickText('.tab', 'Home')
    await wait(600)
    await clickText('button', 'Play')
    await wait(1500)
    await shot('demo-08-connecting')
    app.quit()
    return
  }
  if (only === 'kbm') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true }))`)
    await js('location.reload()')
    await wait(2000)
    await clickText('.nav-item', 'Settings')
    await clickText('.nav-item', 'Controller')
    await wait(500)
    await js(`document.querySelector('.mouse-test')?.scrollIntoView({ block: 'center' })`)
    await shot('kbm-01-tester')
    await js(`[...document.querySelectorAll('h2, h3')].find(h => h.textContent.includes('Keyboard & mouse'))?.scrollIntoView({ block: 'start' })`)
    await shot('kbm-02-settings')
    await js(`[...document.querySelectorAll('h2, h3')].find(h => h.textContent.trim() === 'Mouse buttons')?.scrollIntoView({ block: 'start' })`)
    await shot('kbm-03-buttons')
    app.quit()
    return
  }
  if (only === 'debugstream') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1' }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('button', 'Play')
    await wait(1500)
    const info = await js(`(() => {
      const c = document.querySelector('.content')
      const r = c?.getBoundingClientRect()
      const first = c?.firstElementChild
      const fr = first?.getBoundingClientRect()
      const stage = document.querySelector('.connect-stage')
      return { contentRect: r && [r.x, r.y, r.width, r.height], contentStyle: c && getComputedStyle(c).cssText.length, children: c?.children.length, firstTag: first?.tagName, firstClass: first?.className, firstRect: fr && [fr.x, fr.y, fr.width, fr.height], html: c?.innerHTML.slice(0, 600), stage: !!stage, stageRect: stage && JSON.stringify(stage.getBoundingClientRect()), title: document.querySelector('.stage-title')?.textContent }
    })()`)
    fs.writeFileSync(path.join(outDir, 'debug.json'), JSON.stringify(info, null, 1))
    await shot('dbg')
    app.quit()
    return
  }
  if (only === 'settingsall') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('.tab', 'Settings')
    for (const label of ['Account', 'General', 'Graphics', 'Network', 'Audio', 'Display', 'Privacy', 'Advanced', 'Updates', 'About']) {
      await clickText('.nav-item', label)
      await shot(`set-${label.toLowerCase()}`)
    }
    app.quit()
    return
  }
  if (only === 'calmstream') {
    // Needs NEXUS_DEMO_STREAM=1. While streaming only the game is on screen: no top bar content,
    // no toolbar until the mouse reaches the bottom edge, no messages, no statistics unless asked.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '${app.getVersion()}', display: { ...s.display, overlayLevel: 'detailed' } }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('button', 'Play')
    await wait(9000)
    const visible = (sel: string) => js(`[...document.querySelectorAll('${sel}')].filter((e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05 }).length`)
    const atStart = { toolbar: await visible('[role="toolbar"]'), toasts: await visible('.toast'), brand: await visible('.topbar .brand'), overlay: await visible('[aria-label="Performance overlay"]'), banners: await visible('.cheatsheet, .kbm-chip') }
    await shot('calm-01-stream')
    // A message raised during the stream (e.g. a background warning) must not appear.
    await js(`window.dispatchEvent(new CustomEvent('nx-test-toast'))`)
    win.webContents.sendInputEvent({ type: 'mouseMove', x: 700, y: 400 })
    await wait(400)
    const middleMove = await visible('[role="toolbar"]')
    const h = win.getContentSize()[1]
    win.webContents.sendInputEvent({ type: 'mouseMove', x: 700, y: h - 30 })
    await wait(500)
    const bottomMove = await visible('[role="toolbar"]')
    const buttons = await js(`[...document.querySelectorAll('[role="toolbar"] button')].map((b) => b.getAttribute('aria-label') || b.textContent.trim())`)
    await shot('calm-02-toolbar')
    await wait(3200)
    const hidesAgain = await visible('[role="toolbar"]')
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F2' })
    await wait(1500)
    await shot('calm-03-stats')
    const statsOn = await visible('[aria-label="Performance overlay"]')
    fs.writeFileSync(path.join(outDir, 'calmstream.json'), JSON.stringify({ atStart, middleMove, bottomMove, buttons, hidesAgain, statsOn }, null, 1))
    app.quit()
    return
  }
  if (only === 'companion') {
    // Needs NEXUS_DEMO_STREAM=1 and NEXUS_COMPANION_ADDR=127.0.0.1. Turn the phone companion on in
    // Settings, check the QR and link, stream, then load the page in a phone-sized window.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '${app.getVersion()}', companion: { on: false } }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('.tab', 'Settings')
    await clickText('.nav-item', 'General')
    await wait(400)
    await js(`document.querySelector('[aria-label="Phone as a second screen"]')?.click()`)
    await wait(1200)
    await js(`document.querySelector('.companion')?.scrollIntoView({ block: 'center' })`)
    await wait(300)
    await shot('companion-01-settings')
    const ui = await js(`({ qr: !!document.querySelector('.companion svg.qr path'), shown: document.querySelector('.companion-url')?.textContent })`)
    const url = await js(`window.nexus.companion.info().then((i) => i?.url ?? null)`)
    const get = async (u: string) => {
      const r = await net.fetch(u)
      return { status: r.status, body: await r.text() }
    }
    const idle = url ? JSON.parse((await get(url.replace('/?', '/api/state?'))).body) : null
    const noKey = url ? (await get(url.replace(/\?k=.*/, ''))).status : null
    await clickText('.tab', 'Home')
    await wait(600)
    await clickText('button', 'Play')
    await wait(9000)
    const live = url ? JSON.parse((await get(url.replace('/?', '/api/state?'))).body) : null
    let phoneShot = false
    if (url) {
      const phone = new BrowserWindow({ width: 390, height: 844, show: false, webPreferences: { partition: 'companion-check' } })
      await phone.loadURL(url)
      await wait(2500)
      const img = await phone.webContents.capturePage()
      fs.writeFileSync(path.join(outDir, 'companion-02-phone.png'), img.toPNG())
      phoneShot = true
      phone.destroy()
    }
    fs.writeFileSync(path.join(outDir, 'companion.json'), JSON.stringify({ ui, urlShape: url?.replace(/k=.*/, 'k=<key>'), idle, noKey, live: live && { streaming: live.streaming, title: live.title, consoleName: live.consoleName, stats: live.stats, achievements: live.achievements && { earned: live.achievements.earned, total: live.achievements.total, next: live.achievements.next.length } }, phoneShot }, null, 1))
    app.quit()
    return
  }
  if (only === 'awaycheck') {
    // Away-from-home check on this PC's real network (two public STUN servers). Records the verdict
    // shape only: NAT kind, path, profile, step count (no addresses).
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, lastSeenVersion: '${app.getVersion()}', activeProfileId: 'balanced' }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('.tab', 'Network')
    await wait(800)
    await clickText('button', 'Check this network')
    const t0 = Date.now()
    const verdict = await js(`(async () => { for (let i = 0; i < 300; i++) { const v = document.querySelector('.away-verdict'); if (v) return { path: v.className.replace('away-verdict', '').trim(), headline: v.querySelector('strong')?.textContent, chips: [...v.querySelectorAll('.chip')].map((c) => c.textContent.replace(/[0-9]+ ms/, 'N ms')), points: v.querySelectorAll('li').length, profile: v.querySelector('.away-profile strong')?.textContent, steps: document.querySelectorAll('.away-steps li.done').length }; await new Promise((r) => setTimeout(r, 100)) } return null })()`)
    const tookS = Math.round((Date.now() - t0) / 1000)
    await js(`document.querySelector('.away-verdict')?.scrollIntoView({ block: 'center' })`)
    await wait(300)
    await shot('away-01')
    await clickText('.away-profile button', 'Use ')
    await wait(500)
    const active = await js(`window.nexus.settings.get().then((s) => s.activeProfileId)`)
    fs.writeFileSync(path.join(outDir, 'awaycheck.json'), JSON.stringify({ verdict, tookS, active }, null, 1))
    app.quit()
    return
  }
  if (only === 'autosharp') {
    // Needs NEXUS_DEMO_STREAM=1. Auto sharpness judges the loopback scene, applies it, A/B flips it
    // in Stream settings, and the learned strength is saved for the game.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '${app.getVersion()}', activeProfileId: 'balanced', autoSharpness: { on: true, games: {} } }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('button', 'Play')
    await wait(9000)
    const cfg = () => js(`window.__nxSession?.renderer.currentConfig().sharpness ?? null`)
    const before = await cfg()
    // Auto sharpness is silent now: watch the renderer's strength move from the profile's.
    const tuned = await js(`(async () => { for (let i = 0; i < 400; i++) { const v = window.__nxSession?.renderer.currentConfig().sharpness; if (v !== undefined && v !== ${before}) return v; await new Promise((r) => setTimeout(r, 100)) } return null })()`)
    const toasts = await js(`document.querySelectorAll('.toast').length`)
    const saved = await js(`(async () => { for (let i = 0; i < 400; i++) { const s = await window.nexus.settings.get(); const g = s.autoSharpness.games['1000']; if (g) return g; await new Promise((r) => setTimeout(r, 150)) } return null })()`)
    const logs = await js(`window.nexus.logs.recent().then((l) => l.filter((e) => /Auto sharpness/.test(e.message)).map((e) => e.message))`)
    fs.writeFileSync(path.join(outDir, 'autosharp.json'), JSON.stringify({ before, tuned, toasts, saved, logs }, null, 1))
    app.quit()
    return
  }
  if (only === 'pictureab') {
    // Picture: A/B on the test scene, Use B, and the learned list with Forget.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, lastSeenVersion: '${app.getVersion()}', activeProfileId: 'cinematic', autoSharpness: { on: true, games: { '1000': { name: 'Demo Racer', value: 0.45, sessions: 3 }, '1001': { name: 'Sample Quest', value: 0.25, sessions: 1 } } } }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('.tab', 'Picture')
    const b = await js(`(async () => { for (let i = 0; i < 100; i++) { const x = [...document.querySelectorAll('.segmented button')].find((e) => e.textContent.startsWith('B · Auto')); if (x) return x.textContent; await new Promise((r) => setTimeout(r, 100)) } return null })()`)
    await clickText('.segmented button', 'B · Auto')
    await wait(400)
    await js(`[...document.querySelectorAll('.card')].find((c) => c.textContent.includes('Auto sharpness'))?.scrollIntoView({ block: 'center' })`)
    await wait(300)
    await shot('pictureab-01')
    const learned = await js(`[...document.querySelectorAll('.learned-list li')].map((l) => l.innerText.split(String.fromCharCode(10)).join(' | '))`)
    await clickText('button', "Use B as this profile")
    await wait(300)
    const aAfter = await js(`[...document.querySelectorAll('.segmented button')].find((e) => e.textContent.startsWith('A · '))?.textContent`)
    await clickText('.learned-list button', 'Forget')
    await wait(400)
    const afterForget = await js(`document.querySelectorAll('.learned-list li').length`)
    fs.writeFileSync(path.join(outDir, 'pictureab.json'), JSON.stringify({ b, learned, aAfter, afterForget }, null, 1))
    app.quit()
    return
  }
  if (only === 'lowstart') {
    // Needs NEXUS_DEMO=1 NEXUS_DEMO_STREAM=1. The loopback console claims 1080p but sends 720p: the
    // app should reconnect once by itself, then offer a button when the next start is low too.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '${app.getVersion()}', activeProfileId: 'balanced' }))`)
    await js('location.reload()')
    await wait(2500)
    // NEXUS_LOWSTART_CONTROL=1: an honest 720p console; nothing should happen.
    if (process.env.NEXUS_LOWSTART_CONTROL !== '1') await js('window.__loopbackLowStart = true')
    await clickText('button', 'Play')
    const t0 = Date.now()
    // The restart is silent: count frames-from-the-start in the log, and anything shown on screen.
    let shown = 0
    const firstFrames = async () => (await js(`window.nexus.logs.recent().then((l) => l.filter((e) => /First frame/.test(e.message)).length)`)) as number
    const base = await firstFrames()
    let restartAfterS: number | null = null
    for (let i = 0; i < 90; i++) {
      await wait(500)
      shown = Math.max(shown, (await js(`document.querySelectorAll('.toast').length`)) as number)
      if (restartAfterS === null && (await firstFrames()) >= base + 2) restartAfterS = Math.round((Date.now() - t0) / 1000)
    }
    await shot('lowstart-01-after')
    const toast = shown
    const toastAfterS = restartAfterS
    const banner = null
    const bannerAfterS = null
    const hist = await js(`window.nexus.session.history().then((r) => (Array.isArray(r) ? r : []).slice(0, 2).map((x) => ({ endReason: x.endReason, lowStart: x.summary.lowStart, resolution: x.summary.resolution, server: x.summary.serverResolution })))`)
    const logs = await js(`window.nexus.logs.recent().then((l) => l.filter((e) => /First frame|started at/.test(e.message)).map((e) => e.message))`)
    fs.writeFileSync(path.join(outDir, 'lowstart.json'), JSON.stringify({ toast, toastAfterS, banner, bannerAfterS, hist, logs }, null, 1))
    app.quit()
    return
  }
  if (only === 'streamui') {
    // Needs NEXUS_DEMO=1 NEXUS_DEMO_STREAM=1: a loopback "console" streams a test scene.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', display: { ...s.display, overlayLevel: 'detailed' } }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('button', 'Play')
    await wait(7000)
    await shot('su-01-streaming')
    const tb = (label: string) => js(`document.querySelector('[aria-label="${label}"]')?.click()`)
    const poke = () => win.webContents.sendInputEvent({ type: 'mouseMove', x: 700, y: 500 })
    await poke()
    await wait(300)
    await shot('su-02-toolbar')
    await tb('Achievements')
    await shot('su-03-achievements')
    await tb('Switch game')
    await shot('su-04-games')
    fs.writeFileSync(path.join(outDir, 'games.json'), JSON.stringify(await js(`[...document.querySelectorAll('.game-mini .art')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), e.querySelector('img') ? 'img' : 'letter', getComputedStyle(e).display] })`)))
    await tb('Audio')
    await shot('su-05-audio')
    await tb('Audio')
    await win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F8' })
    await wait(250)
    const info = await js(`({ content: document.querySelector('.content')?.getBoundingClientRect().height, video: document.querySelector('video')?.videoWidth, title: document.querySelector('.now-playing')?.textContent })`)
    fs.writeFileSync(path.join(outDir, 'streamui.json'), JSON.stringify(info))
    await shot('su-06-screenshot')
    app.quit()
    return
  }
  if (only === 'streamui2') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', replayBuffer: true }))`)
    await js('location.reload()')
    await wait(2500)
    // A fake controller: its buttons can be held from the page.
    await js(`(() => {
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
      const pad = { id: 'Fake Xbox Controller', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons, timestamp: 0 }
      navigator.getGamepads = () => [pad]
      window.__hold = (ids, ms) => new Promise((r) => { ids.forEach((i) => (buttons[i].pressed = true)); setTimeout(() => { ids.forEach((i) => (buttons[i].pressed = false)); setTimeout(r, 120) }, ms) })
    })()`)
    await clickText('button', 'Play')
    await wait(9000)
    const key = (code: string, modifiers: ('control' | 'alt' | 'shift')[] = []) => win.webContents.sendInputEvent({ type: 'keyDown', keyCode: code, modifiers })
    await key('F6')
    await wait(2500)
    await shot('s2-01-record-that')
    await key('F7')
    await wait(3000)
    await key('F7')
    await wait(2000)
    await js(`window.__hold([4, 5, 8], 900)`)
    await wait(400)
    await shot('s2-02-pad-menu')
    fs.writeFileSync(path.join(outDir, 'focus.json'), JSON.stringify(await js(`({ active: document.activeElement?.outerHTML.slice(0, 160), input: document.documentElement.dataset.input, hasFocus: document.hasFocus(), outline: document.activeElement ? getComputedStyle(document.activeElement).outlineStyle : null })`)))
    await js(`window.__hold([1], 150)`)
    await wait(600)
    await key('F1')
    await shot('s2-03-key-guide')
    await key('F1')
    const files = await js(`window.nexus.captures.list().then((l) => l.map((f) => ({ name: f.name, kind: f.kind, size: f.size, game: f.game })))`)
    await key('Q', ['control', 'alt'])
    await wait(2500)
    await shot('s2-04-after-disconnect')
    fs.writeFileSync(path.join(outDir, 'streamui2.json'), JSON.stringify({ files }, null, 1))
    app.quit()
    return
  }
  if (only === 'streamui3') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', controller: { ...s.controller, kbmMode: 'on' }, display: { ...s.display, overlayLevel: 'engineering' } }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('button', 'Play')
    await wait(7000)
    await shot('s3-01-kbm-engineering')
    await win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'CapsLock' })
    await wait(250)
    await shot('s3-02-layout-switch')
    await win.webContents.sendInputEvent({ type: 'mouseMove', x: 700, y: 500 })
    const tb = (label: string) => js(`document.querySelector('[aria-label="${label}"]')?.click()`)
    await tb('Controllers')
    await shot('s3-03-controllers')
    await tb('Stream settings')
    await shot('s3-04-stream-settings')
    app.quit()
    return
  }
  if (only === 'palette2') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, lastSeenVersion: '9.9.9' }))`)
    await js('location.reload()')
    await wait(2500)
    await win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['control'] })
    await wait(400)
    for (const ch of 'night') await win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await shot('p2-01-night')
    app.quit()
    return
  }
  if (only === 'whatsnew') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, lastSeenVersion: '${process.env.NEXUS_LAST_SEEN ?? '0.15.0'}' }))`)
    await js('location.reload()')
    await wait(3000)
    await shot('wn-01')
    const wn = await js(`({ title: document.querySelector('.modal h2')?.textContent ?? null, lines: [...document.querySelectorAll('.whatsnew-highlights li')].map((l) => l.innerText.split(String.fromCharCode(10)).join(' ')).slice(0, 30) })`)
    await clickText('.modal button', 'Show the full notes')
    await wait(500)
    await shot('wn-02-full')
    const fullSections = await js(`document.querySelectorAll('.notes-version').length`)
    fs.writeFileSync(path.join(outDir, 'whatsnew.json'), JSON.stringify({ ...wn, fullSections }, null, 1))
    app.quit()
    return
  }
  if (only === 'gamesetup') {
    // Needs NEXUS_DEMO_STREAM=1. Remembers Competitive for Demo Racer, reconnects on Balanced, checks the switch and the restore.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', activeProfileId: 'competitive', perGame: {}, display: { ...s.display, startFullscreen: false } }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('button', 'Play')
    await wait(6000)
    await win.webContents.sendInputEvent({ type: 'mouseMove', x: 700, y: 900 })
    await js(`document.querySelector('[aria-label="Stream settings"]')?.click()`)
    await wait(400)
    await js(`document.querySelector('[aria-label="Remember for Demo Racer"]')?.click()`)
    await wait(600)
    await shot('gs-01-remember')
    const saved = await js(`window.nexus.settings.get().then((s) => s.perGame)`)
    await win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Q', modifiers: ['control', 'alt'] })
    await wait(1500)
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, activeProfileId: 'balanced' }))`)
    await wait(500)
    await clickText('button', 'Play')
    await wait(6000)
    const during = await js(`window.nexus.settings.get().then((s) => s.activeProfileId)`)
    await win.webContents.sendInputEvent({ type: 'mouseMove', x: 700, y: 900 })
    await wait(300)
    await shot('gs-02-applied')
    await win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Q', modifiers: ['control', 'alt'] })
    await wait(1500)
    const after = await js(`window.nexus.settings.get().then((s) => s.activeProfileId)`)
    fs.writeFileSync(path.join(outDir, 'gamesetup.json'), JSON.stringify({ saved, during, after }))
    app.quit()
    return
  }
  if (only === 'backup') {
    // NEXUS_BACKUP_FILE=<path>. Phase 'export' writes this profile's setup; phase 'import' (fresh userData) reads it back.
    if (process.env.NEXUS_BACKUP_PHASE === 'export') {
      await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, activeProfileId: 'competitive', perGame: { '1000': { name: 'Demo Racer', profileId: 'cinematic' } }, gpuPreference: 'low-power', audio: { ...s.audio, volume: 0.42 } }))`)
      const r = await js(`window.nexus.backup.export({ images: true, history: true })`)
      fs.writeFileSync(path.join(outDir, 'export.json'), JSON.stringify(r))
    } else {
      await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true }))`)
      await js('location.reload()')
      await wait(2500)
      await clickText('.tab', 'Settings')
      await clickText('.nav-item', 'Other PCs')
      await clickText('button', 'Choose file')
      await wait(800)
      await shot('bk-01-preview')
      await clickText('.modal button', 'Import')
      await wait(1200)
      await shot('bk-02-imported')
      const after = await js(`window.nexus.settings.get().then((s) => ({ active: s.activeProfileId, perGame: s.perGame, gpu: s.gpuPreference, volume: s.audio.volume }))`)
      const brand = fs.existsSync(path.join(app.getPath('userData'), 'brand')) ? fs.readdirSync(path.join(app.getPath('userData'), 'brand')).length : 0
      fs.writeFileSync(path.join(outDir, 'import.json'), JSON.stringify({ after, brand }))
    }
    app.quit()
    return
  }
  if (only === 'vpad') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', controller: { ...s.controller, kbmMode: 'on' }, display: { ...s.display, startFullscreen: false, overlayLevel: 'minimal' } }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('button', 'Play')
    await wait(6000)
    await win.webContents.sendInputEvent({ type: 'mouseMove', x: 700, y: 900 })
    await js(`document.querySelector('[aria-label="On-screen controller"]')?.click()`)
    await wait(500)
    const r = await js(`(() => { const b = document.querySelector('[aria-label="A"]').getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) } })()`)
    const zoom = win.webContents.getZoomFactor()
    await win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(r.x * zoom), y: Math.round(r.y * zoom), button: 'left', clickCount: 1 })
    await wait(200)
    await shot('vp-01-holding-a')
    const held = await js(`({ pressed: !!document.querySelector('.vp-btn.is-pressed'), locked: !!document.pointerLockElement })`)
    await win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(r.x * zoom), y: Math.round(r.y * zoom), button: 'left', clickCount: 1 })
    await wait(200)
    const released = await js(`({ pressed: !!document.querySelector('.vp-btn.is-pressed'), locked: !!document.pointerLockElement })`)
    // A click on the stream itself must not capture the mouse while the pad is open.
    await win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(300 * zoom), y: Math.round(300 * zoom), button: 'left', clickCount: 1 })
    await win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(300 * zoom), y: Math.round(300 * zoom), button: 'left', clickCount: 1 })
    await wait(300)
    const lockedAfterStreamClick = await js(`!!document.pointerLockElement`)
    // Drag the grip 200 px left.
    const g = await js(`(() => { const b = document.querySelector('.vp-grip').getBoundingClientRect(); const p = document.querySelector('.vpad').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, left: p.left } })()`)
    await win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(g.x * zoom), y: Math.round(g.y * zoom), button: 'left', clickCount: 1 })
    for (let k = 1; k <= 5; k++) await win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round((g.x - k * 40) * zoom), y: Math.round(g.y * zoom) })
    await win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round((g.x - 200) * zoom), y: Math.round(g.y * zoom), button: 'left', clickCount: 1 })
    await wait(300)
    const leftAfter = await js(`document.querySelector('.vpad').getBoundingClientRect().left`)
    await shot('vp-02-moved')
    const consoleSaw = await js(`window.__loopbackButtons || null`)
    fs.writeFileSync(path.join(outDir, 'vpad.json'), JSON.stringify({ held, released, consoleSaw, lockedAfterStreamClick, moved: Math.round(g.left - leftAfter) }))
    app.quit()
    return
  }
  if (only === 'library') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '9.9.9' }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('.tab', 'Library')
    await wait(1200)
    await shot('lib-01-library')
    await js(`document.querySelector('.lib-open')?.click()`)
    await wait(1500)
    await shot('lib-02-game')
    await js('document.querySelector(".content").scrollTo(0, 520)')
    await shot('lib-03-game-scrolled')
    await js('document.querySelector(".content").scrollTo(0, 0)')
    await clickText('button', 'Back')
    await wait(1000)
    await shot('lib-04-back')
    await clickText('.tab', 'Home')
    await wait(800)
    await js(`document.querySelectorAll('.game')[1]?.click()`)
    await wait(1500)
    await shot('lib-05-game-from-home')
    app.quit()
    return
  }
  if (only === 'latency') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', display: { ...s.display, startFullscreen: false, overlayLevel: 'off' } }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('button', 'Play')
    await wait(9000)
    await win.webContents.sendInputEvent({ type: 'mouseMove', x: 700, y: 900 })
    await js(`document.querySelector('[aria-label="Latency"]')?.click()`)
    await wait(1500)
    await shot('lat-01')
    await js(`document.querySelector('[aria-label="Stream settings"]')?.click()`)
    await wait(500)
    await shot('lat-02-netmode')
    await win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Q', modifiers: ['control', 'alt'] })
    await wait(1500)
    app.quit()
    return
  }
  if (only === 'tilt') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '9.9.9' }))`)
    await js('location.reload()')
    await wait(2500)
    const zoom = win.webContents.getZoomFactor()
    const r = await js(`(() => { const b = document.querySelectorAll('.game .art')[2].getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } })()`)
    for (let k = 0; k <= 6; k++) {
      await win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round((r.x + r.w * (0.2 + k * 0.1)) * zoom), y: Math.round((r.y + r.h * 0.25) * zoom) })
      await wait(40)
    }
    await wait(150)
    await shot('tilt-01')
    const state = await js(`(() => { const el = document.querySelectorAll('.game .art')[2]; return { tilting: el.classList.contains('tilting'), transform: getComputedStyle(el).transform } })()`)
    await win.webContents.sendInputEvent({ type: 'mouseMove', x: 20, y: 300 })
    await wait(300)
    const after = await js(`document.querySelectorAll('.game .art')[2].classList.contains('tilting')`)
    fs.writeFileSync(path.join(outDir, 'tilt.json'), JSON.stringify({ state, after }))
    app.quit()
    return
  }
  if (only === 'vpadjump') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', controller: { ...s.controller, kbmMode: 'on' }, display: { ...s.display, startFullscreen: false, overlayLevel: 'off' } }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('button', 'Play')
    await wait(6000)
    await win.webContents.sendInputEvent({ type: 'mouseMove', x: 700, y: 900 })
    await js(`document.querySelector('[aria-label="On-screen controller"]')?.click()`)
    await wait(600)
    const zoom = win.webContents.getZoomFactor()
    const rects = () => js(`[...document.querySelectorAll('.vp-btn')].map((b) => { const r = b.getBoundingClientRect(); return [b.getAttribute('aria-label'), Math.round(r.x), Math.round(r.y), Math.round(r.width)] })`)
    const before = await rects()
    const moves: unknown[] = []
    for (const [label] of before as [string][]) {
      const c = await js(`(() => { const r = document.querySelector('[aria-label="${label}"].vp-btn').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
      await win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(c.x * zoom), y: Math.round(c.y * zoom), button: 'left', clickCount: 1 })
      await wait(120)
      const during = await rects()
      if (label === 'A') await shot('vj-a-down')
      await win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(c.x * zoom), y: Math.round(c.y * zoom), button: 'left', clickCount: 1 })
      await wait(160)
      const after = (await rects()) as [string, number, number, number][]
      const diff = [...(during as [string, number, number, number][]).filter((d, i) => d[0] !== label && (Math.abs(d[1] - (before as [string, number, number, number][])[i][1]) > 1 || Math.abs(d[2] - (before as [string, number, number, number][])[i][2]) > 1)), ...after.filter((d, i) => Math.abs(d[1] - (before as [string, number, number, number][])[i][1]) > 1 || Math.abs(d[2] - (before as [string, number, number, number][])[i][2]) > 1).map((d) => ['after-release', ...d])]
      if (diff.length) moves.push({ pressed: label, moved: diff })
    }
    const received = await js(`window.__loopbackButtons || null`)
    fs.writeFileSync(path.join(outDir, 'vpadjump.json'), JSON.stringify({ before, moves, received }, null, 1))
    app.quit()
    return
  }
  if (only === 'realfriends') {
    // Read-only, real account: Friends page and a friend's games compared with yours.
    await wait(5000)
    await clickText('button', 'Got it') // What's new, when the data copy last saw an older version
    await js(`document.querySelector('.friend-rail .friend')?.click()`)
    await wait(8000)
    await shot('rf-friends')
    const page = await js(`({ header: document.querySelector('.page-header p')?.textContent, rows: document.querySelectorAll('.friend-row').length, chips: [...document.querySelectorAll('.chip-row .chip')].map((c) => c.textContent), selected: document.querySelector('.friend-row.on strong')?.textContent ? 'yes' : 'no', hero: document.querySelector('.friend-facts')?.textContent ? 'facts' : 'none', games: document.querySelectorAll('.vs-row').length, shared: document.querySelectorAll('.vs-row.shared').length, common: document.querySelector('.friend-detail .row .muted')?.textContent ?? null, msg: document.querySelector('.friend-detail p.muted')?.textContent ? 'message' : null })`)
    // Check each friend's games load (or show the privacy message) and nothing renders broken.
    const per: unknown[] = []
    const n = await js(`document.querySelectorAll('.friend-row').length`)
    for (let i = 0; i < Math.min(n, 9); i++) {
      await js(`document.querySelectorAll('.friend-row')[${i}].click()`)
      await wait(3500)
      per.push(await js(`({ games: document.querySelectorAll('.vs-row').length, shared: document.querySelectorAll('.vs-row.shared').length, bars: document.querySelectorAll('.vs-bar').length, msg: !!document.querySelector('.friend-detail p.muted'), h2h: !!document.querySelector('.h2h'), tally: [...document.querySelectorAll('.h2h-tally b')].map((b) => Number(b.textContent)), gsBar: !!document.querySelector('.h2h-gs'), facts: document.querySelectorAll('.h2h-facts li').length, gs: [...document.querySelectorAll('.h2h-side b')].map((b) => b.textContent !== '—') })`))
    }
    await shot('rf-friends-last')
    await clickText('.chip-row .chip', 'Online')
    await wait(500)
    const onlineRows = await js(`document.querySelectorAll('.friend-row').length`)
    await clickText('.chip-row .chip', 'All')
    await js(`document.querySelector('.vs-row')?.click()`)
    await wait(6000)
    await shot('rf-game')
    await wait(3000)
    const game = await js(`document.querySelector('.game-hero-text h1')?.textContent ?? null`)
    const whoPlayed = await js(`[...document.querySelectorAll('.who-played li')].map((li) => li.innerText.split(String.fromCharCode(10)).join(' | '))`)
    const broken = await js(`[...document.querySelectorAll('.page img')].filter((i) => i.complete && i.naturalWidth === 0).length`)
    fs.writeFileSync(path.join(outDir, 'realfriends.json'), JSON.stringify({ page, per, onlineRows, game, whoPlayed, brokenOnGame: broken }, null, 1))
    app.quit()
    return
  }
  if (only === 'friendalert') {
    // Needs NEXUS_DEMO=1. A friend starts a game between two checks: a real Windows notification
    // is shown; selecting it opens Friends on that friend.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1' }))`)
    await js('location.reload()')
    await wait(2500)
    const fr = (xuid: string, gamertag: string, online: boolean, playing?: string) => ({ xuid, gamertag, online, favorite: true, status: playing ?? (online ? 'Online' : 'Offline'), playing })
    const snaps = [[fr('9002', 'QuietFalcon', true), fr('9004', 'Copperleaf', false)], [fr('9002', 'QuietFalcon', true, 'Test Arena'), fr('9004', 'Copperleaf', true)]]
    let n = 0
    const shown: string[] = []
    const made: Electron.Notification[] = []
    const stop = watchFriends({
      load: async () => snaps[Math.min(n++, 1)],
      mode: () => 'favorites',
      signedIn: () => true,
      streaming: () => false,
      window: () => null,
      intervalMs: 1500,
      firstCheckMs: 200,
      onOpen: (xuid) => win.webContents.send(IPC.friendsOpen, xuid),
      onNotify: (note, a) => {
        made.push(note)
        note.on('show', () => shown.push(a.title))
      }
    })
    await wait(3500)
    stop()
    made[0]?.emit('click')
    await wait(2500)
    await shot('fa-friends')
    const page = await js(`({ route: !!document.querySelector('.friends-page'), selected: document.querySelector('.friend-row.on strong')?.textContent ?? null })`)
    fs.writeFileSync(path.join(outDir, 'friendalert.json'), JSON.stringify({ created: made.map((m) => m.title), shown, page }, null, 1))
    made.forEach((m) => m.close())
    app.quit()
    return
  }
  if (only === 'profile') {
    // CPU profile of a page load (Chrome DevTools protocol): self time per function, top 30.
    const dbg = win.webContents.debugger
    dbg.attach('1.3')
    await dbg.sendCommand('Profiler.enable')
    await dbg.sendCommand('Profiler.setSamplingInterval', { interval: 100 })
    // Cold start: no compiled-code or HTTP cache.
    await win.webContents.session.clearCache()
    await win.webContents.session.clearCodeCaches({})
    await dbg.sendCommand('Network.enable')
    await dbg.sendCommand('Network.setCacheDisabled', { cacheDisabled: true })
    await dbg.sendCommand('Profiler.start')
    await js('location.reload()')
    await wait(2500)
    const marks = await js(`(() => { const m = (n) => Math.round(performance.getEntriesByName(n)[0]?.startTime ?? -1); return { eval: m('nx-eval'), layout: m('nx-layout'), commit: m('nx-first-commit'), fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1) } })()`)
    const { profile } = (await dbg.sendCommand('Profiler.stop')) as { profile: { nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number }; hitCount?: number }[]; samples: number[]; timeDeltas: number[] } }
    const self = new Map<number, number>()
    profile.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0)))
    const byFn = new Map<string, number>()
    for (const n of profile.nodes) {
      const us = self.get(n.id) ?? 0
      if (!us) continue
      const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`
      byFn.set(k, (byFn.get(k) ?? 0) + us)
    }
    const top = [...byFn].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, us]) => `${(us / 1000).toFixed(1)} ms  ${k}`)
    fs.writeFileSync(path.join(outDir, 'profile.txt'), `${JSON.stringify(marks)}\n${top.join('\n')}`)
    dbg.detach()
    app.quit()
    return
  }
  if (only === 'startup') {
    // Renderer startup cost: bundle evaluation and first React commit, median of 7 reloads.
    const first = await js(`(() => { const m = (n) => Math.round(performance.getEntriesByName(n)[0]?.startTime ?? -1); return { eval: m('nx-eval'), layout: m('nx-layout'), paint: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1), commit: m('nx-first-commit'), sinceProcessStart: Math.round(performance.timeOrigin + (performance.getEntriesByName('nx-first-commit')[0]?.startTime ?? 0)) } })()`)
    first.sinceProcessStart -= Math.round(Date.now() - process.uptime() * 1000)
    const runs: { eval: number; commit: number; tile: number; dcl: number }[] = []
    for (let i = 0; i < 8; i++) {
      await js('location.reload()')
      await wait(2500)
      const r = await js(`(() => { const m = (n) => Math.round(performance.getEntriesByName(n)[0]?.startTime ?? -1); const nav = performance.getEntriesByType('navigation')[0]; return { eval: m('nx-eval'), commit: m('nx-first-commit'), tile: -1, dcl: Math.round(nav?.domContentLoadedEventEnd ?? -1) } })()`)
      if (i > 0) runs.push(r)
    }
    const med = (k: 'eval' | 'commit' | 'dcl') => runs.map((r) => r[k]).sort((a, b) => a - b)[Math.floor(runs.length / 2)]
    const assets = fs.readdirSync(path.join(__dirname, '../renderer/assets')).map((f) => ({ f, kb: Math.round(fs.statSync(path.join(__dirname, '../renderer/assets', f)).size / 1024) }))
    fs.writeFileSync(path.join(outDir, 'startup.json'), JSON.stringify({ first, median: { eval: med('eval'), commit: med('commit'), dcl: med('dcl') }, runs, assets }, null, 1))
    app.quit()
    return
  }
  if (only === 'mini') {
    // Needs NEXUS_DEMO=1 NEXUS_DEMO_STREAM=1. Mini player: window size/position, always on top,
    // video keeps playing, normal window restored (also from full screen and after disconnecting).
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1' }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('button', 'Play')
    await wait(7000)
    const b = () => ({ ...win.getBounds(), top: win.isAlwaysOnTop(), full: win.isFullScreen() })
    const vt = () => js(`document.querySelector('video')?.currentTime ?? -1`)
    const out: Record<string, unknown> = { before: b() }
    const key = async (k: string) => {
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: k })
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: k })
      await wait(1200)
    }
    await key('F3')
    out.mini = b()
    const t0 = await vt()
    await wait(1500)
    out.videoAdvancing = (await vt()) > t0
    out.ui = await js(`({ bar: !!document.querySelector('.mini-bar'), toolbar: !!document.querySelector('[aria-label="Stream controls"]'), overlay: !!document.querySelector('.perf-overlay, .overlay') })`)
    win.webContents.sendInputEvent({ type: 'mouseMove', x: 200, y: 150 })
    await wait(500)
    await shot('mini-01')
    await key('F3')
    out.restored = b()
    win.setFullScreen(true)
    await wait(1500)
    await key('F3')
    out.miniFromFull = b()
    await key('F3')
    await wait(800)
    out.backToFull = b()
    win.setFullScreen(false)
    await wait(1500)
    await key('F3')
    await js(`document.querySelector('.mini-bar [aria-label="Disconnect"]')?.click()`)
    await wait(2500)
    out.afterDisconnect = b()
    out.windowState = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'window-state.json'), 'utf8'))
    fs.writeFileSync(path.join(outDir, 'mini.json'), JSON.stringify(out, null, 1))
    app.quit()
    return
  }
  if (only === 'realaccent') {
    // Real account (data copy): profile colour accent applied; rendered colours and contrast measured.
    await wait(3000)
    await clickText('button', 'Got it')
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, display: { ...s.display, accent: 'profile' } }))`)
    await wait(4000)
    const measure = () =>
      js(`(() => {
        const cs = getComputedStyle(document.documentElement)
        const v = (n) => cs.getPropertyValue(n).trim()
        const btn = document.querySelector('.btn.primary')
        const b = btn ? getComputedStyle(btn) : null
        return { accent: v('--accent'), text: v('--accent-text'), rgb: v('--accent-rgb'), button: b ? { bg: b.backgroundColor, color: b.color } : null }
      })()`)
    const profile = await js(`window.nexus.profile.get().then((r) => (r.ok ? r.value.color ?? null : r.error.code))`)
    const home = await measure()
    await shot('ra-home')
    await clickText('.tab', 'Settings')
    await wait(800)
    await clickText('.nav-item', 'Display')
    await wait(800)
    await shot('ra-settings')
    await clickText('.accent-option', 'Xbox green')
    await wait(800)
    const back = await measure()
    await clickText('.accent-option', 'My Xbox colour')
    await wait(500)
    fs.writeFileSync(path.join(outDir, 'realaccent.json'), JSON.stringify({ profile, home, back }, null, 1))
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, display: { ...s.display, accent: 'xbox' } }))`)
    await wait(500)
    app.quit()
    return
  }
  if (only === 'sessioncard') {
    // Needs NEXUS_DEMO=1 NEXUS_DEMO_STREAM=1: a loopback stream, disconnect, then Share on the summary.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '${app.getVersion()}' }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('button', 'Play')
    await wait(9000)
    win.webContents.sendInputEvent({ type: 'mouseMove', x: 700, y: 500 })
    await wait(300)
    await clickText('button', 'Disconnect')
    await wait(3000)
    const sheet = await js(`!!document.querySelector('.summary-sheet')`)
    await wait(1500)
    const unlocks = await js(`document.querySelector('.session-unlocks')?.innerText ?? null`)
    await shot('sc-summary')
    await clickText('.summary-sheet button', 'Share')
    await wait(4000)
    await shot('sc-home')
    const dir = screenshotDir()
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /session/i.test(f)).map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t) : []
    let png: { w: number; h: number } | null = null
    if (files[0] && Date.now() - files[0].t < 60_000) {
      const img = nativeImage.createFromPath(path.join(dir, files[0].f))
      png = { w: img.getSize().width, h: img.getSize().height }
      fs.copyFileSync(path.join(dir, files[0].f), path.join(outDir, 'session-card.png'))
      fs.unlinkSync(path.join(dir, files[0].f))
    }
    const clip = (await clipboard.read()).map((i) => i.types)
    fs.writeFileSync(path.join(outDir, 'sessioncard.json'), JSON.stringify({ sheet, unlocks, file: files[0]?.f ?? null, png, clip }, null, 1))
    app.quit()
    return
  }
  if (only === 'background') {
    // Needs NEXUS_DEMO=1 NEXUS_DEMO_STREAM=1. Keep running in the background: close hides, opening
    // again shows, closing mid-stream ends the stream, and with the setting off closing really closes.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '${app.getVersion()}', keepRunning: true }))`)
    await js('location.reload()')
    await wait(2500)
    const out: Record<string, unknown> = {}
    win.close()
    await wait(800)
    out.afterClose = { destroyed: win.isDestroyed(), visible: !win.isDestroyed() && win.isVisible() }
    app.emit('second-instance', {}, [process.execPath], process.cwd())
    await wait(800)
    out.afterReopen = { visible: win.isVisible() }
    await clickText('button', 'Play')
    await wait(8000)
    out.streaming = await js(`!!document.querySelector('video')`)
    win.close()
    await wait(3000)
    out.afterCloseStreaming = { visible: win.isVisible(), stillStreamScreen: await js(`!!document.querySelector('.pad-scope video')`), home: await js(`!!document.querySelector('.stage')`) }
    win.show()
    await wait(500)
    await clickText('.tab', 'Settings')
    await clickText('.nav-item', 'General')
    await wait(600)
    await shot('bg-settings')
    out.switches = await js(`[...document.querySelectorAll('[role=switch]')].filter((b) => /background|Windows/.test(b.getAttribute('aria-label'))).map((b) => [b.getAttribute('aria-label'), b.getAttribute('aria-checked'), b.disabled])`)
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, keepRunning: false }))`)
    await wait(500)
    fs.writeFileSync(path.join(outDir, 'background.json'), JSON.stringify(out, null, 1))
    win.close() // with the setting off this really closes, and the app quits
    return
  }
  if (only === 'xblstatus') {
    // Home banner and Network Lab line for Xbox Live status (demo: NEXUS_DEMO_XBL_DOWN=1 simulates an outage).
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '${app.getVersion()}' }))`)
    await js('location.reload()')
    await wait(4000)
    await clickText('button', 'Got it')
    const banner = await js(`document.querySelector('.xbox-status-banner')?.innerText ?? null`)
    await shot('xs-home')
    await clickText('.tab', 'Network')
    await wait(2500)
    const line = await js(`document.querySelector('.xbl-status')?.textContent ?? null`)
    fs.writeFileSync(path.join(outDir, 'xblstatus.json'), JSON.stringify({ banner, line }, null, 1))
    app.quit()
    return
  }
  if (only === 'picture2') {
    // Picture page works on a second visit (shared GPU device): GPU pass costs are measured.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '${app.getVersion()}' }))`)
    await js('location.reload()')
    await wait(3000)
    const read = () => js(`[...document.querySelectorAll('.stat .value')].slice(0, 4).map((e) => e.childNodes[0]?.textContent)`)
    await clickText('.tab', 'Picture')
    await wait(3000)
    const first = await read()
    await clickText('.tab', 'Home')
    await wait(1000)
    await clickText('.tab', 'Picture')
    await wait(3000)
    const second = await read()
    await shot('pic-second')
    fs.writeFileSync(path.join(outDir, 'picture2.json'), JSON.stringify({ first, second }, null, 1))
    app.quit()
    return
  }
  if (only === 'memorypages') {
    // GPU/renderer memory after visiting one page 4 times (back to Home in between), per page.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '${app.getVersion()}' }))`)
    await js('location.reload()')
    await wait(4000)
    const m = () => {
      const a = app.getAppMetrics()
      const by = (t: string) => Math.round(a.filter((x) => x.type === t).reduce((n, x) => n + x.memory.workingSetSize, 0) / 1024)
      return { gpu: by('GPU'), tab: by('Tab') }
    }
    const out: Record<string, unknown> = { start: m() }
    const pages = process.env.NEXUS_MEM_PAGES ? process.env.NEXUS_MEM_PAGES.split(',') : ['Library', 'Consoles', 'Keyboard', 'Captures', 'Network', 'Settings', 'Picture']
    const rounds = Number(process.env.NEXUS_MEM_ROUNDS ?? 4)
    for (const t of pages) {
      const series = []
      for (let i = 0; i < rounds; i++) {
        await clickText('.tab', t)
        await wait(1500)
        await clickText('.tab', 'Home')
        await wait(1200)
        series.push(m())
      }
      out[t] = series
    }
    fs.writeFileSync(path.join(outDir, 'memorypages.json'), JSON.stringify(out, null, 1))
    app.quit()
    return
  }
  if (only === 'memory') {
    // Leak check: memory after start, after visiting every page 5 times, and after 3 stream start/stops.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '${app.getVersion()}' }))`)
    await js('location.reload()')
    await wait(4000)
    const dbg = win.webContents.debugger
    dbg.attach('1.3')
    await dbg.sendCommand('HeapProfiler.enable')
    const measure = async () => {
      await dbg.sendCommand('HeapProfiler.collectGarbage')
      await wait(500)
      const heap = Math.round((await js('performance.memory.usedJSHeapSize')) / 1e6)
      const dom = await js('document.getElementsByTagName("*").length')
      const procs = app.getAppMetrics().map((m) => ({ type: m.type, mb: Math.round(m.memory.workingSetSize / 1024) }))
      return { heapMB: heap, domNodes: dom, totalMB: procs.reduce((n, p) => n + p.mb, 0), procs }
    }
    const out: Record<string, unknown> = { start: await measure() }
    const tabs = ['Library', 'Consoles', 'Keyboard', 'Captures', 'Picture', 'Network', 'Settings', 'Home']
    for (let round = 0; round < 5; round++) {
      for (const t of tabs) {
        await clickText('.tab', t)
        await wait(500)
      }
      await js(`document.querySelector('.avatar-btn')?.click()`)
      await wait(700)
      await clickText('.tab', 'Home')
      await wait(500)
      await js(`document.querySelector('.game-rail .game:not(.jump)')?.click()`)
      await wait(900)
      await clickText('.tab', 'Home')
      await wait(500)
      if (round === 0) out.afterRound1 = await measure()
    }
    out.afterPages = await measure()
    for (let i = 0; i < 3; i++) {
      await clickText('.tab', 'Home')
      await wait(600)
      await clickText('button', 'Play')
      await wait(7000)
      win.webContents.sendInputEvent({ type: 'mouseMove', x: 700, y: 500 })
      await wait(300)
      await clickText('button', 'Disconnect')
      await wait(2500)
      await js(`document.querySelector('.summary-sheet .btn.ghost')?.click()`)
      if (i === 0) out.afterStream1 = await measure()
    }
    out.afterStreams = await measure()
    dbg.detach()
    fs.writeFileSync(path.join(outDir, 'memory.json'), JSON.stringify(out, null, 1))
    app.quit()
    return
  }
  if (only === 'palettesettings') {
    // Quick settings in search toggle the real settings.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, lastSeenVersion: '${app.getVersion()}', keepRunning: false, friendAlerts: 'favorites', display: { ...s.display, accent: 'xbox' } }))`)
    await js('location.reload()')
    await wait(2500)
    const run = async (q: string) => {
      await js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true }))`)
      await wait(400)
      await js(`(() => { const i = document.querySelector('.palette input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(q)}); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
      await wait(300)
      const top = await js(`document.querySelector('.palette-list [role=option]')?.textContent ?? null`)
      await win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Return' })
      await wait(600)
      return top
    }
    const tops = [await run('keep running'), await run('xbox colour'), await run('friend notifications')]
    const after = await js(`window.nexus.settings.get().then((s) => ({ keepRunning: s.keepRunning, accent: s.display.accent, friendAlerts: s.friendAlerts }))`)
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, keepRunning: false, friendAlerts: 'favorites', display: { ...s.display, accent: 'xbox' } }))`)
    fs.writeFileSync(path.join(outDir, 'palettesettings.json'), JSON.stringify({ tops, after }, null, 1))
    app.quit()
    return
  }
  if (only === 'streamach') {
    // Needs NEXUS_DEMO=1 NEXUS_DEMO_STREAM=1 NEXUS_DEMO_UNLOCK_AFTER_MS=11000: the in-stream panel's
    // order (likeliest next first), rarity labels, and "New" on an achievement unlocked mid-stream.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '${app.getVersion()}' }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('button', 'Play')
    await wait(14000)
    win.webContents.sendInputEvent({ type: 'mouseMove', x: 700, y: 500 })
    await wait(300)
    await js(`document.querySelector('[aria-label="Achievements"]')?.click()`)
    await wait(1500)
    const next = await js(`[...document.querySelectorAll('.ach-panel .ach .ach-rarity')].map((e) => e.textContent)`)
    await clickText('.ach-panel button', 'Unlocked')
    await wait(800)
    const unlocked = await js(`[...document.querySelectorAll('.ach-panel .ach')].map((e) => ({ name: e.querySelector('strong')?.textContent, isNew: !!e.querySelector('.ach-new') }))`)
    await shot('sa-unlocked')
    fs.writeFileSync(path.join(outDir, 'streamach.json'), JSON.stringify({ next, unlocked }, null, 1))
    app.quit()
    return
  }
  if (only === 'tips') {
    // Home tips: next tip, an action that opens a page, and turning tips off.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '${app.getVersion()}', tips: { show: true, dismissed: [] } }))`)
    await js('location.reload()')
    await wait(3000)
    const tip = () => js(`document.querySelector('.tip-card .tip-text')?.textContent ?? null`)
    const first = await tip()
    await js(`document.querySelector('.tip-card')?.scrollIntoView({ block: 'center' })`)
    await wait(400)
    await shot('tips-01')
    await clickText('.tip-card button', 'Next tip')
    await wait(500)
    const second = await tip()
    await clickText('.tip-card button', 'Next tip')
    await clickText('.tip-card button', 'Next tip')
    await wait(500)
    const fourth = await tip()
    await clickText('.tip-card button', 'Settings')
    await wait(800)
    const openedSettings = await js(`!!document.querySelector('.settings-nav [aria-current="page"]') && document.querySelector('.settings-nav [aria-current="page"]').textContent`)
    await clickText('.tab', 'Home')
    await wait(800)
    const afterAction = await tip()
    await js(`document.querySelector('.tip-card [aria-label="Turn off tips"]')?.click()`)
    await wait(500)
    const gone = await js(`!document.querySelector('.tip-card')`)
    const saved = await js(`window.nexus.settings.get().then((s) => s.tips)`)
    fs.writeFileSync(path.join(outDir, 'tips.json'), JSON.stringify({ first, second, fourth, openedSettings, afterAction, gone, saved }, null, 1))
    app.quit()
    return
  }
  if (only === 'firstrun') {
    // A brand-new user: the setup walkthrough renders and every step can be reached.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: false, lastSeenVersion: '' }))`)
    await js('location.reload()')
    await wait(3000)
    await shot('fr-01')
    const steps: string[] = []
    for (let i = 0; i < 8; i++) {
      steps.push(await js(`(document.querySelector('.onboarding h1, .onboarding h2, main h1, h1')?.textContent ?? '').slice(0, 60)`))
      const moved = await js(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(Continue|Next|Skip|Get started|Done|Finish|Start|Not now)/i.test(x.textContent.trim()) && !x.disabled); if (b) { b.click(); return b.textContent.trim() } return null })()`)
      if (!moved) break
      steps.push(`→ ${moved}`)
      await wait(900)
    }
    await shot('fr-02-end')
    const whatsNew = await js(`!!document.querySelector('.modal')`)
    fs.writeFileSync(path.join(outDir, 'firstrun.json'), JSON.stringify({ steps, whatsNewShownToNewUser: whatsNew }, null, 1))
    app.quit()
    return
  }
  if (only === 'xboxbutton') {
    // The Xbox button logo (brand slot xbox-button) on the on-screen controller, normal and pressed,
    // and on the controller diagram in Settings.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '${app.getVersion()}' }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('button', 'Play')
    await wait(7000)
    win.webContents.sendInputEvent({ type: 'mouseMove', x: 700, y: 500 })
    await wait(300)
    await js(`document.querySelector('[aria-label="On-screen controller"]')?.click()`)
    await wait(1200)
    const mark = await js(`(() => { const i = document.querySelector('.vp-btn[aria-label="Xbox button"] img.xbox-mark'); return { logo: !!i && i.complete && i.naturalWidth > 0, w: i?.getBoundingClientRect().width ?? null } })()`)
    const r = await js(`(() => { const b = document.querySelector('.vp-btn[aria-label="Xbox button"]').getBoundingClientRect(); return [b.x, b.y, b.width, b.height] })()`)
    const crop = async (name: string) => {
      const img = await win.webContents.capturePage({ x: Math.round(r[0] - 70), y: Math.round(r[1] - 40), width: 220, height: 120 })
      fs.writeFileSync(path.join(outDir, `${name}.png`), img.toPNG())
    }
    await crop('xb-normal')
    win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(r[0] + r[2] / 2), y: Math.round(r[1] + r[3] / 2), button: 'left', clickCount: 1 })
    await wait(250)
    await crop('xb-pressed')
    win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(r[0] + r[2] / 2), y: Math.round(r[1] + r[3] / 2), button: 'left', clickCount: 1 })
    await wait(300)
    const received = await js(`window.__loopbackButtons ?? null`)
    // Controller diagram (Controllers panel) with the logo.
    await js(`document.querySelector('[aria-label="Controllers"]')?.click()`)
    await wait(1200)
    const diagram = await js(`(() => { const im = [...document.querySelectorAll('svg image')].find((i) => (i.getAttribute('href') || '').includes('xbox-button')); if (!im) return null; im.scrollIntoView({ block: 'center' }); const b = im.getBoundingClientRect(); return [b.x, b.y, b.width] })()`)
    if (diagram) {
      await wait(300)
      const d = diagram as number[]
      const img = await win.webContents.capturePage({ x: Math.max(0, Math.round(d[0] - 120)), y: Math.max(0, Math.round(d[1] - 50)), width: 260, height: 130 })
      fs.writeFileSync(path.join(outDir, 'xb-diagram.png'), img.toPNG())
    }
    fs.writeFileSync(path.join(outDir, 'xboxbutton.json'), JSON.stringify({ mark, received, diagram }, null, 1))
    app.quit()
    return
  }
  if (only === 'xbdiagram') {
    // The Xbox button logo on the controller diagram (Settings › Controller).
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, lastSeenVersion: '${app.getVersion()}' }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('.tab', 'Settings')
    await clickText('.nav-item', 'Controller')
    await wait(1500)
    const d = await js(`(() => { const im = [...document.querySelectorAll('svg image')].find((i) => (i.getAttribute('href') || '').includes('xbox-button')); if (!im) return null; im.scrollIntoView({ block: 'center' }); return true })()`)
    await wait(500)
    const r = await js(`(() => { const im = [...document.querySelectorAll('svg image')].find((i) => (i.getAttribute('href') || '').includes('xbox-button')); if (!im) return null; const b = im.getBoundingClientRect(); return [b.x, b.y, b.width] })()`)
    if (r) {
      const img = await win.webContents.capturePage({ x: Math.max(0, Math.round(r[0] - 160)), y: Math.max(0, Math.round(r[1] - 60)), width: 340, height: 170 })
      fs.writeFileSync(path.join(outDir, 'xb-diagram.png'), img.toPNG())
    }
    fs.writeFileSync(path.join(outDir, 'xbdiagram.json'), JSON.stringify({ found: d, rect: r }))
    app.quit()
    return
  }
  if (only === 'messages') {
    // Messages (demo inbox): Home badge, the view, filters, link and Compare games buttons.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, lastSeenVersion: '${app.getVersion()}' }))`)
    await js('location.reload()')
    await wait(3000)
    const homeBadge = await js(`document.querySelector('.friend-rail')?.closest('section')?.querySelector('.seg-badge')?.textContent ?? null`)
    await clickText('button', 'Messages')
    await wait(1500)
    await shot('messages-01')
    const view = await js(`({ h1: document.querySelector('.page-header h1')?.textContent, sub: document.querySelector('.page-header p')?.textContent, rows: document.querySelectorAll('.msg-row').length, unreadRows: document.querySelectorAll('.msg-row.unread').length, titles: [...document.querySelectorAll('.msg-title')].map((e) => e.textContent), texts: [...document.querySelectorAll('.msg-text')].map((e) => e.textContent), buttons: [...document.querySelectorAll('.msg-actions button')].map((b) => b.textContent.trim()) })`)
    await clickText('.chip', 'Unread')
    await wait(300)
    const unreadOnly = await js(`document.querySelectorAll('.msg-row').length`)
    await clickText('.chip', 'From Xbox')
    await wait(300)
    await clickText('.msg-actions button', "See what's new")
    await clickText('.chip', 'All')
    await wait(300)
    await clickText('.msg-actions button', 'Compare games')
    await wait(1500)
    const afterCompare = await js(`({ h1: document.querySelector('.page-header h1')?.textContent, selected: document.querySelector('.friend-row.on strong')?.textContent, h2h: !!document.querySelector('.h2h') })`)
    const urls = fs.existsSync(path.join(outDir, 'opened-urls.txt')) ? fs.readFileSync(path.join(outDir, 'opened-urls.txt'), 'utf8').trim().split('\n') : []
    await js(`(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })) })()`)
    await wait(400)
    fs.writeFileSync(path.join(outDir, 'messages.json'), JSON.stringify({ homeBadge, view, unreadOnly, afterCompare, urls }, null, 1))
    app.quit()
    return
  }
  if (only === 'h2h') {
    // Head to head with a friend (demo data): scoreline, Gamerscore bar, race facts open the game.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, lastSeenVersion: '${app.getVersion()}' }))`)
    await js('location.reload()')
    await wait(3000)
    await js(`document.querySelector('.friend-rail .friend')?.click()`)
    await wait(2500)
    await shot('h2h-01')
    const card = await js(`({ text: document.querySelector('.h2h')?.innerText ?? null, tally: document.querySelector('.h2h-tally')?.getAttribute('aria-label'), gs: document.querySelector('.h2h-gs')?.getAttribute('aria-label'), facts: [...document.querySelectorAll('.h2h-facts button')].map((b) => b.innerText.split(String.fromCharCode(10)).join(' ')) })`)
    await js(`document.querySelector('.h2h-facts button')?.click()`)
    await wait(2000)
    const opened = await js(`document.querySelector('.game-page h1, .page h1')?.textContent ?? null`)
    fs.writeFileSync(path.join(outDir, 'h2h.json'), JSON.stringify({ card, opened }, null, 1))
    app.quit()
    return
  }
  if (only === 'guides') {
    // Achievement guide links: expand a row, open a guide (recorded, not opened, in capture mode).
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, lastSeenVersion: '${app.getVersion()}' }))`)
    await js('location.reload()')
    await wait(3000)
    await js(`(() => { const b = [...document.querySelectorAll('.game-rail .game:not(.jump)')][0]; b && b.click() })()`)
    await wait(2500)
    await js(`document.querySelector('.ach-hunter')?.scrollIntoView({ block: 'start' })`)
    await wait(500)
    await js(`document.querySelectorAll('.ach-row .ach-main')[1]?.click()`)
    await wait(500)
    await shot('guides-01')
    const state = await js(`({ expanded: document.querySelectorAll('.ach-guides').length, aria: document.querySelectorAll('.ach-row .ach-main')[1]?.getAttribute('aria-expanded'), buttons: [...document.querySelectorAll('.ach-guides button')].map((b) => b.textContent) })`)
    await clickText('.ach-guides button', 'Watch a guide')
    await clickText('.ach-guides button', 'Read tips')
    await wait(800)
    const urls = fs.existsSync(path.join(outDir, 'opened-urls.txt')) ? fs.readFileSync(path.join(outDir, 'opened-urls.txt'), 'utf8').trim().split('\n') : []
    fs.writeFileSync(path.join(outDir, 'guides.json'), JSON.stringify({ state, urls }, null, 1))
    app.quit()
    return
  }
  if (only === 'report') {
    // Report a problem: modal, saved file (moved out of Documents afterwards) and the GitHub link.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, lastSeenVersion: '${app.getVersion()}' }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('.tab', 'Settings')
    await clickText('.nav-item', 'About')
    await wait(500)
    await clickText('button', 'Report a problem')
    await wait(600)
    await js(`(() => { const t = document.querySelector('.report-text'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'The picture froze after ten minutes. My mail is test@example.com'); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await shot('report-01')
    await clickText('.modal button', 'Open on GitHub')
    await wait(2500)
    const urls = fs.existsSync(path.join(outDir, 'opened-urls.txt')) ? fs.readFileSync(path.join(outDir, 'opened-urls.txt'), 'utf8').trim().split('\n') : []
    const dir = path.join(app.getPath('documents'), 'Arnav Xbox Streaming', 'Reports')
    const file = fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => path.join(dir, f)).sort().pop() : undefined
    let fileCheck: unknown = null
    if (file && Date.now() - fs.statSync(file).mtimeMs < 60_000) {
      const text = fs.readFileSync(file, 'utf8')
      fileCheck = { bytes: text.length, hasXuidUrl: /xuid\(\d+\)/.test(text), hasEmail: /test@example\.com/.test(text), hasDescription: text.includes('picture froze') }
      fs.renameSync(file, path.join(outDir, path.basename(file)))
    }
    const body = urls[0] ? decodeURIComponent(urls[0].split('&body=')[1] ?? '') : null
    fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify({ url: urls[0]?.slice(0, 120), urlLength: urls[0]?.length, body, fileCheck }, null, 1))
    app.quit()
    return
  }
  if (only === 'palettefriend') {
    // Search finds a friend by gamertag (only once you type) and opens them; the stream toolbar shows the clock.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '${app.getVersion()}' }))`)
    await js('location.reload()')
    await wait(2500)
    await js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true }))`)
    await wait(600)
    const empty = await js(`[...document.querySelectorAll('.palette-list [role=option]')].some((o) => /QuietFalcon/.test(o.textContent))`)
    await js(`(() => { const i = document.querySelector('.palette input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'quiet'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await wait(400)
    const found = await js(`[...document.querySelectorAll('.palette-list [role=option]')].map((o) => o.textContent).slice(0, 3)`)
    await shot('pf-palette')
    await win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Return' })
    await wait(1500)
    const page = await js(`({ friends: !!document.querySelector('.friends-page'), selected: document.querySelector('.friend-row.on strong')?.textContent ?? null })`)
    let clock: unknown = null
    if (process.env.NEXUS_DEMO_STREAM === '1') {
      await clickText('.tab', 'Home')
      await wait(800)
      await clickText('button', 'Play')
      await wait(8000)
      win.webContents.sendInputEvent({ type: 'mouseMove', x: 700, y: 500 })
      await wait(400)
      clock = await js(`document.querySelector('.toolbar-clock')?.textContent ?? null`)
      await shot('pf-toolbar')
    }
    fs.writeFileSync(path.join(outDir, 'palettefriend.json'), JSON.stringify({ friendsInEmptyList: empty, found, page, clock }, null, 1))
    app.quit()
    return
  }
  if (only === 'realcard') {
    // Real account (data copy): makes the stats card from Profile; checks the saved PNG and clipboard.
    await wait(3000)
    await clickText('button', 'Got it')
    await js(`document.querySelector('.avatar-btn')?.click()`)
    await wait(8000)
    await clickText('button', 'Share card')
    await wait(6000)
    const toast = await js(`[...document.querySelectorAll('.toast')].map((t) => t.textContent)`)
    const dir = screenshotDir()
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /Stats card/i.test(f)).map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t) : []
    let png: { w: number; h: number; bytes: number } | null = null
    if (files[0]) {
      const img = nativeImage.createFromPath(path.join(dir, files[0].f))
      png = { w: img.getSize().width, h: img.getSize().height, bytes: fs.statSync(path.join(dir, files[0].f)).size }
      fs.copyFileSync(path.join(dir, files[0].f), path.join(outDir, 'stats-card.png'))
      fs.unlinkSync(path.join(dir, files[0].f)) // leave the user's Captures as they were
    }
    const clip = (await clipboard.read()).map((i) => i.types)
    // Theme colour from an Xbox Live (images-eds) picture: that host rejects size parameters.
    const xblColor = await js(`(async () => { const p = await window.nexus.profile.get(); const r = await window.nexus.titles.recent(); const eds = (r.ok ? r.value : []).map((t) => t.image).find((u) => u && u.includes('images-eds')) ?? (p.ok ? p.value.picture : null); return { url: eds ? eds.slice(0, 50) : null, color: eds ? await window.nexus.titles.color(eds) : null } })()`)
    const edsUrl = await js(`(async () => { const p = await window.nexus.profile.get(); return p.ok ? p.value.picture ?? null : null })()`)
    let edsFetch: unknown = null
    if (edsUrl) {
      const res = await net.fetch(edsUrl)
      const buf = Buffer.from(await res.arrayBuffer())
      edsFetch = { status: res.status, type: res.headers.get('content-type'), bytes: buf.length, decodes: !nativeImage.createFromBuffer(buf).isEmpty() }
    }
    fs.writeFileSync(path.join(outDir, 'realcard.json'), JSON.stringify({ toast, file: files[0]?.f ?? null, png, clipboard: clip, xblColor, edsFetch }, null, 1))
    app.quit()
    return
  }
  if (only === 'realpages') {
    // Real account (data copy): screenshots of the pages not covered elsewhere.
    await wait(3000)
    await clickText('button', 'Got it')
    const playlog = await js(`(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('nx.playlog.')); if (!k) return null; const log = JSON.parse(localStorage.getItem(k)); return Object.entries(log).map(([d, g]) => [d, Object.keys(g).length, Object.values(g).reduce((n, v) => n + v.minutes, 0)]) })()`)
    fs.writeFileSync(path.join(outDir, 'playlog.json'), JSON.stringify(playlog))
    for (const tab of ['Consoles', 'Network', 'Captures', 'Keyboard']) {
      await clickText('.tab', tab)
      await wait(3500)
      await shot(`rp-${tab.toLowerCase()}`)
    }
    app.quit()
    return
  }
  if (only === 'realhunter') {
    // Read-only, real account: time to first game tile (cold vs cached start), now-playing card,
    // achievement hunter ordering checked against the achievements service.
    const firstTile = await js(`(async () => { for (let i = 0; i < 1500 && !document.querySelector('.game-rail .game img.cover, .game-rail .game .letter'); i++) await new Promise((r) => setTimeout(r, 20)); return Math.round(performance.now()) })()`)
    await wait(6000)
    await clickText('button', 'Got it') // What's new, when the data copy last saw an older version
    await wait(400)
    await shot('rh-home')
    const home = await js(`({ np: document.querySelector('.stage-np')?.innerText ?? null, play: document.querySelector('.stage .btn.primary')?.innerText, tiles: document.querySelectorAll('.game-rail .game').length, friends: document.querySelectorAll('.friend').length })`)
    const opened = await js(`(() => { const b = [...document.querySelectorAll('.game-rail .game:not(.jump)')].find((x) => x.querySelector('.game-progress:not(.none)')); b && b.click(); return b ? b.querySelector('strong')?.textContent ?? null : null })()`)
    await wait(7000)
    await js(`document.querySelector('.ach-hunter')?.scrollIntoView({ block: 'start' })`)
    await wait(1500)
    await shot('rh-game-hunter')
    const ui = await js(`[...document.querySelectorAll('.ach-row')].map((r) => ({ name: r.querySelector('strong')?.textContent, rarity: r.querySelector('.ach-rarity')?.textContent ?? null, locked: r.classList.contains('locked') }))`)
    const header = await js(`document.querySelector('.ach-hunter .rail-count')?.textContent ?? null`)
    const features = await js(`[...document.querySelectorAll('.feature-chip')].map((e) => e.textContent)`)
    await js(`document.querySelector('.feature-chips')?.scrollIntoView({ block: 'center' })`)
    await wait(600)
    await shot('rh-game-features')
    const side = await js(`[...document.querySelectorAll('.up-next li')].map((l) => l.innerText.split(String.fromCharCode(10)).join(' | '))`)
    await clickText('.ach-filters .chip', 'Rarest unlocked')
    await wait(800)
    await shot('rh-game-rarest')
    const rarest = await js(`[...document.querySelectorAll('.ach-row')].slice(0, 5).map((r) => r.querySelector('.ach-rarity')?.textContent ?? null)`)
    await js(`(() => { const i = document.querySelector('.ach-hunter input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'the'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await wait(600)
    const searched = await js(`[...document.querySelectorAll('.ach-row strong')].map((s) => s.textContent)`)
    const imgs = await js(`(async () => { for (const i of document.querySelectorAll('.page img')) { i.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 80)) } await new Promise((r) => setTimeout(r, 2500)); return [...document.querySelectorAll('.page img')].filter((i) => !(i.complete && i.naturalWidth > 0)).map((i) => i.src.slice(0, 80)) })()`)
    fs.writeFileSync(path.join(outDir, 'realhunter.json'), JSON.stringify({ firstTileMs: firstTile, home, opened, header, features, side, ui, rarest, searched, brokenImages: imgs }, null, 1))
    app.quit()
    return
  }
  if (only === 'realmessages') {
    // Read-only, real account: the messages inbox. Records counts only (no names, no message text).
    await wait(5000)
    await clickText('button', 'Got it')
    await js(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim().startsWith('Messages')); b && b.click() })()`)
    await wait(6000)
    const r = await js(`(async () => { for (const i of document.querySelectorAll('.msg-row img')) { i.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 60)) } await new Promise((r) => setTimeout(r, 2000)); const rows = [...document.querySelectorAll('.msg-row')]; return { h1: document.querySelector('.page-header h1')?.textContent, rows: rows.length, unread: rows.filter((x) => x.classList.contains('unread')).length, system: rows.filter((x) => x.querySelector('.msg-pic.xbox')).length, unnamed: [...document.querySelectorAll('.msg-title')].filter((t) => t.textContent.includes('Xbox player')).length, withText: rows.filter((x) => x.querySelector('.msg-text')).length, attachmentOnly: [...document.querySelectorAll('.msg-text')].filter((t) => t.textContent.startsWith('Sent something')).length, links: [...document.querySelectorAll('.msg-actions button')].filter((b) => !b.textContent.includes('Compare')).length, compare: [...document.querySelectorAll('.msg-actions button')].filter((b) => b.textContent.includes('Compare')).length, times: [...document.querySelectorAll('.msg-when')].filter((t) => t.textContent.trim()).length, pictures: document.querySelectorAll('.msg-pic img').length, broken: [...document.querySelectorAll('.msg-pic img')].filter((i) => !(i.complete && i.naturalWidth > 0)).length, brokenSrc: [...document.querySelectorAll('.msg-pic img')].filter((i) => !(i.complete && i.naturalWidth > 0)).map((i) => { try { const u = new URL(i.src); return u.protocol + '//' + u.host + ' ' + u.pathname.split('/').slice(0, 2).join('/') + (u.search ? ' ?' + [...u.searchParams.keys()].join(',') : '') } catch { return 'bad url' } }), error: !!document.querySelector('.messages .empty .icon-alert, .messages .empty strong') && document.querySelector('.messages .empty strong')?.textContent } })()`)
    fs.writeFileSync(path.join(outDir, 'realmessages.json'), JSON.stringify(r, null, 1))
    app.quit()
    return
  }
  if (only === 'realcheck') {
    // Read-only check against the signed-in account: compares what the Profile page shows with the
    // achievements service. Writes nothing to settings.
    await wait(4000)
    const out = await js(`(async () => {
      const prof = await window.nexus.profile.get(true)
      const recent = await window.nexus.titles.recent(true)
      const titles = recent.ok ? recent.value : []
      const rows = []
      for (const t of titles.slice(0, Number(window.__rawLimit || 40))) {
        const a = await window.nexus.titles.achievements(t.titleId)
        rows.push({ name: t.name, devices: t.devices, hub: t.achievements || null, hubProgress: t.progress ?? null, minutes: t.minutesPlayed ?? null, api: a.ok ? { earned: a.value.earned, total: a.value.total, gs: a.value.gamerscore, max: a.value.maxGamerscore, withRarity: a.value.list.filter((x) => x.rarity !== undefined).length } : { error: a.error.message } })
      }
      return { profile: prof.ok ? { gamerscore: prof.value.gamerscore } : prof.error, count: titles.length, rows }
    })()`)
    fs.writeFileSync(path.join(outDir, 'realcheck.json'), JSON.stringify(out, null, 1))
    await clickText('button', 'Got it') // What's new, when the data copy last saw an older version
    await js(`document.querySelector('.avatar-btn')?.click()`)
    await wait(9000)
    await shot('real-profile-1')
    await js(`document.querySelector('.unlock-feed')?.closest('section')?.scrollIntoView({ block: 'start' })`)
    await wait(700)
    await shot('real-profile-feed')
    // Recent unlocks on screen vs. the newest unlocks the achievements service reports for the same games.
    const feed = await js(`(async () => {
      const ui = [...document.querySelectorAll('.unlock-day li strong')].map((e) => e.textContent)
      const days = [...document.querySelectorAll('.unlock-day h3')].map((e) => e.textContent)
      const head = document.querySelector('.unlock-feed')?.closest('section')?.querySelector('.rail-count')?.textContent ?? null
      const r = await window.nexus.titles.recent()
      const games = r.ok ? r.value.filter((g) => g.achievements && g.achievements.earned > 0).slice(0, 6) : []
      const all = []
      for (const g of games) { const a = await window.nexus.titles.achievements(g.titleId); if (a.ok) all.push(...a.value.list.filter((x) => x.unlocked && x.unlockedAt)) }
      const api = all.sort((a, b) => b.unlockedAt - a.unlockedAt).slice(0, ui.length).map((a) => a.name)
      return { head, days, ui, api, same: JSON.stringify(ui) === JSON.stringify(api) }
    })()`)
    fs.writeFileSync(path.join(outDir, 'feed.json'), JSON.stringify(feed, null, 1))
    // Easy wins on screen vs. an independent computation from the achievements service.
    const easy = await js(`(async () => {
      const ui = [...document.querySelectorAll('.easy-card strong')].map((e) => e.textContent)
      const r = await window.nexus.titles.recent()
      const games = r.ok ? r.value.filter((g) => g.achievements && g.achievements.earned > 0).slice(0, 6) : []
      const all = []
      for (const g of games) { const a = await window.nexus.titles.achievements(g.titleId); if (a.ok) all.push(...a.value.list.filter((x) => !x.unlocked && x.rarity !== undefined).map((x) => ({ ...x, t: g.titleId }))) }
      all.sort((a, b) => b.rarity - a.rarity || b.gamerscore - a.gamerscore)
      const per = {}, api = []
      for (const x of all) { if ((per[x.t] ?? 0) >= 2) continue; per[x.t] = (per[x.t] ?? 0) + 1; api.push(x.name); if (api.length >= 6) break }
      return { ui, api, same: JSON.stringify(ui) === JSON.stringify(api) }
    })()`)
    await js(`document.querySelector('.easy-card')?.click()`)
    await wait(4000)
    const easyOpened = await js(`({ title: document.querySelector('.game-hero-text h1')?.textContent ?? null, hunter: !!document.querySelector('.ach-hunter') })`)
    await shot('real-easy-game')
    fs.writeFileSync(path.join(outDir, 'easy.json'), JSON.stringify({ ...easy, easyOpened }, null, 1))
    await js(`document.querySelector('.avatar-btn')?.click()`)
    await wait(2500)
    const imgs = await js(`[...document.querySelectorAll('.page img')].map((i) => ({ ok: i.complete && i.naturalWidth > 0, src: i.src.slice(0, 60) }))`)
    fs.writeFileSync(path.join(outDir, 'images.json'), JSON.stringify({ total: imgs.length, broken: imgs.filter((i: { ok: boolean }) => !i.ok) }, null, 1))
    await js('document.querySelector(".content").scrollTo(0, 820)')
    await wait(600)
    await shot('real-profile-2')
    await js('document.querySelector(".content").scrollTo(0, 99999)')
    await wait(600)
    await shot('real-profile-3')
    // Lazy images only load when visible: bring each into view, give it time, then check.
    const broken = async () => {
      await js(`(async () => { for (const i of document.querySelectorAll('.page img')) { i.scrollIntoView({ block: 'center', inline: 'center' }); await new Promise((r) => setTimeout(r, 120)) } })()`)
      await wait(2500)
      return js(`[...document.querySelectorAll('.page img')].filter((i) => !(i.complete && i.naturalWidth > 0)).map((i) => (i.parentElement?.className ?? '') + ' ' + i.src.slice(0, 240))`)
    }
    await clickText('.tab', 'Library')
    await wait(10000)
    await shot('real-library')
    const lib = await js(`({ chips: [...document.querySelectorAll('.lib-tools .chip')].map((c) => c.textContent), tiles: document.querySelectorAll('.lib-tile').length, letters: document.querySelectorAll('.lib-art .letter').length, mine: [...document.querySelectorAll('.lib-tile')].filter((t) => t.querySelector('.lib-mine')).map((t) => t.querySelector('strong').textContent + ': ' + t.querySelector('.lib-mine').textContent) })`)
    const libBroken = await broken()
    await js(`document.querySelector('.lib-open')?.click()`)
    await wait(7000)
    await shot('real-game')
    const game = await js(`({ title: document.querySelector('.game-hero-text h1')?.textContent, meta: document.querySelector('.game-meta')?.textContent, side: [...document.querySelectorAll('.side-card h3')].map((h) => h.textContent), shots: document.querySelectorAll('.game-shot').length })`)
    const gameBroken = await broken()
    await clickText('.tab', 'Home')
    await wait(6000)
    await shot('real-home')
    const homeBroken = await broken()
    fs.writeFileSync(path.join(outDir, 'pages.json'), JSON.stringify({ lib, libBroken, game, gameBroken, homeBroken }, null, 1))
    app.quit()
    return
  }
  if (only === 'streamerror') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', autoReconnect: false }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('button', 'Play')
    await wait(63_000) // the demo session fails after 60 s
    await shot('err-01')
    app.quit()
    return
  }
  if (only === 'gameconnect') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1' }))`)
    await js('location.reload()')
    await wait(2500)
    await shot('gc-01-home')
    await js(`document.querySelector('.game.jump')?.click()`)
    await wait(1800)
    await shot('gc-02-connecting')
    app.quit()
    return
  }
  if (only === 'night') {
    // Loopback WebRTC audio through the night-mode graph; measures signal with and without the keep-alive element.
    const result = await js(`(async () => {
      const gen = new AudioContext(); const osc = gen.createOscillator(); osc.frequency.value = 440
      const dst = gen.createMediaStreamDestination(); osc.connect(dst); osc.start()
      const pc1 = new RTCPeerConnection(), pc2 = new RTCPeerConnection()
      pc1.onicecandidate = (e) => e.candidate && pc2.addIceCandidate(e.candidate)
      pc2.onicecandidate = (e) => e.candidate && pc1.addIceCandidate(e.candidate)
      const remote = new Promise((r) => (pc2.ontrack = (e) => r(e.streams[0] || new MediaStream([e.track]))))
      pc1.addTrack(dst.stream.getAudioTracks()[0], dst.stream)
      await pc1.setLocalDescription(await pc1.createOffer()); await pc2.setRemoteDescription(pc1.localDescription)
      await pc2.setLocalDescription(await pc2.createAnswer()); await pc1.setRemoteDescription(pc2.localDescription)
      const stream = await remote
      const measure = async (keep) => {
        const ctx = new AudioContext({ latencyHint: 'interactive' })
        let el = null
        if (keep) { el = document.createElement('audio'); el.muted = true; el.srcObject = stream; await el.play().catch(() => {}) }
        const src = ctx.createMediaStreamSource(stream); const comp = ctx.createDynamicsCompressor()
        comp.threshold.value = -30; comp.knee.value = 18; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.25
        const g = ctx.createGain(); g.gain.value = 1.9; const an = ctx.createAnalyser()
        src.connect(comp).connect(g).connect(an)
        await ctx.resume(); await new Promise((r) => setTimeout(r, 1500))
        const buf = new Float32Array(an.fftSize); an.getFloatTimeDomainData(buf)
        const rms = Math.sqrt(buf.reduce((n, v) => n + v * v, 0) / buf.length)
        await ctx.close(); if (el) el.srcObject = null
        return rms
      }
      const withKeepAlive = await measure(true)
      const without = await measure(false)
      return { withKeepAlive, without }
    })()`)
    fs.writeFileSync(path.join(outDir, 'night.json'), JSON.stringify(result))
    app.quit()
    return
  }
  if (only === 'copy') {
    seedDemoScreenshots()
    const ok = await js(`window.nexus.captures.list().then((l) => window.nexus.captures.copy(l[0].name))`)
    const items = await clipboard.read()
    const types = items.flatMap((i) => i.types)
    const png = items.find((i) => i.types.includes('image/png'))
    const size = png ? (await png.getType('image/png')).size : 0
    fs.writeFileSync(path.join(outDir, 'copy.json'), JSON.stringify({ ok, types, size }))
    app.quit()
    return
  }
  if (only === 'launch') {
    // Started with --nx-action=…; shows where the app landed.
    await wait(3500)
    await shot('launch-01')
    fs.writeFileSync(path.join(outDir, 'launch.json'), JSON.stringify({ route: await js('document.querySelector(".tab[aria-current=page]")?.textContent ?? null') }))
    app.quit()
    return
  }
  if (only === 'osk') {
    // Controller typing: a fake standard gamepad opens the on-screen keyboard on Library search,
    // types "f", "o", space, deletes, and closes; the search box must hold what was typed.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1' }))`)
    await js('location.reload()')
    await wait(2500)
    await js(`(() => {
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
      const pad = { id: 'Fake Xbox Controller', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons, timestamp: 0 }
      navigator.getGamepads = () => [pad]
      window.__press = (i, ms = 90) => new Promise((r) => { buttons[i].pressed = true; setTimeout(() => { buttons[i].pressed = false; setTimeout(r, 90) }, ms) })
    })()`)
    const press = (i: number) => js(`window.__press(${i})`)
    await clickText('button', 'Got it') // What's new
    await clickText('.tab', 'Library')
    await wait(1500)
    await js(`document.querySelector('.lib-search input')?.focus()`)
    await press(0) // A: open the keyboard on the search box
    await wait(400)
    const opened = await js(`({ open: !!document.querySelector('.osk'), focused: document.activeElement?.textContent ?? null })`)
    // Focus starts on "q" (row 2). Down to "a", right 3 → "f"; A types it.
    await press(13)
    await press(15)
    await press(15)
    await press(15)
    const onF = await js(`document.activeElement?.textContent`)
    await press(0)
    await shot('osk-01-typed-f')
    await press(3) // Y: space
    await press(2) // X: delete the space
    // Up to "r" (row 2), right to "t", A? No: go to "o": up then right 5 from "f" column.
    await press(12)
    for (let i = 0; i < 5; i++) await press(15)
    const onO = await js(`document.activeElement?.textContent`)
    await press(0)
    await wait(300)
    const typed = await js(`document.querySelector('.lib-search input')?.value`)
    const preview = await js(`document.querySelector('.osk-value')?.textContent`)
    await shot('osk-02-typed-fo')
    const tiles = await js(`document.querySelectorAll('.lib-tile').length`)
    await press(1) // B: close
    await wait(300)
    const after = await js(`({ open: !!document.querySelector('.osk'), focusIsInput: document.activeElement === document.querySelector('.lib-search input'), value: document.querySelector('.lib-search input')?.value })`)
    await press(1) // B again: now goes back (Home)
    await wait(600)
    const route = await js(`document.querySelector('.tab[aria-current="page"]')?.textContent`)
    fs.writeFileSync(path.join(outDir, 'osk.json'), JSON.stringify({ opened, onF, onO, typed, preview, tiles, after, route }, null, 1))
    app.quit()
    return
  }
  if (only === 'a11y') {
    // Accessibility audit with axe-core (development dependency) on every main screen.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1', lastSeenVersion: '${app.getVersion()}' }))`)
    await js('location.reload()')
    await wait(3000)
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const axeSrc = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
    const report: Record<string, unknown> = {}
    const audit = async (name: string) => {
      await wait(1500)
      await js(`if (!window.axe) { ${axeSrc} }`)
      report[name] = await js(`axe.run(document, { resultTypes: ['violations'] }).then((r) => r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, count: v.nodes.length, targets: v.nodes.slice(0, 4).map((n) => n.target.join(' ')), why: v.nodes[0]?.failureSummary?.slice(0, 220) })))`)
    }
    await audit('home')
    for (const tab of ['Library', 'Consoles', 'Keyboard', 'Captures', 'Picture', 'Network']) {
      await clickText('.tab', tab)
      await audit(tab.toLowerCase())
    }
    await clickText('.tab', 'Settings')
    for (const sec of ['General', 'Streaming', 'Controller', 'Display', 'Accessibility']) {
      await clickText('.nav-item', sec)
      await audit(`settings-${sec.toLowerCase()}`)
    }
    await js(`document.querySelector('.avatar-btn')?.click()`)
    await audit('profile')
    await js(`window.dispatchEvent(new Event('nx-noop'))`)
    await clickText('.tab', 'Home')
    await wait(1000)
    await js(`document.querySelector('.game-rail .game:not(.jump)')?.click()`)
    await audit('game')
    await clickText('.tab', 'Home')
    await wait(800)
    await js(`document.querySelector('.friend-rail .friend')?.click()`)
    await audit('friends')
    await js(`(() => { const b = [...document.querySelectorAll('.view-switch button')].find((x) => x.textContent.startsWith('Messages')); b && b.click() })()`)
    await wait(800)
    await audit('messages')
    // Overlays: search, the controller keyboard, What's new.
    await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true }))`)
    await wait(300)
    await js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true }))`)
    await audit('palette')
    await win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    await wait(400)
    await clickText('.tab', 'Library')
    await wait(800)
    await js(`(() => {
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
      const pad = { id: 'Fake Xbox Controller', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons, timestamp: 0 }
      navigator.getGamepads = () => [pad]
      window.__press = (i, ms = 90) => new Promise((r) => { buttons[i].pressed = true; setTimeout(() => { buttons[i].pressed = false; setTimeout(r, 90) }, ms) })
    })()`)
    await js(`document.querySelector('.lib-search input')?.focus()`)
    await js('window.__press(0)')
    await audit('osk')
    await js('window.__press(1)')
    await js(`window.dispatchEvent(new CustomEvent('nx-report-problem', { detail: {} }))`)
    await wait(500)
    await audit('report-problem')
    await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await wait(300)
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, lastSeenVersion: '0.1.0' }))`)
    await js('location.reload()')
    await wait(3000)
    await audit('whats-new')
    if (process.env.NEXUS_DEMO_STREAM === '1') {
      await clickText('button', 'Got it')
      await clickText('.tab', 'Home')
      await wait(800)
      await clickText('button', 'Play')
      await wait(7000)
      win.webContents.sendInputEvent({ type: 'mouseMove', x: 700, y: win.getContentSize()[1] - 30 })
      await wait(300)
      await audit('stream')
      for (const label of ['Achievements', 'Switch game', 'Volume']) {
        await js(`document.querySelector('[aria-label="${label}"]')?.click()`)
        await audit(`stream-${label.toLowerCase().replace(/ /g, '-')}`)
        await js(`document.querySelector('[aria-label="${label}"]')?.click()`)
      }
    }
    fs.writeFileSync(path.join(outDir, 'a11y.json'), JSON.stringify(report, null, 1))
    app.quit()
    return
  }
  if (only === 'pad') {
    // Drives the real controller-navigation code with a fake standard gamepad.
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, favoriteConsoleId: 'DEMO-1' }))`)
    await js('location.reload()')
    await wait(2500)
    await js(`(() => {
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
      const pad = { id: 'Fake Xbox Controller', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons, timestamp: 0 }
      navigator.getGamepads = () => [pad]
      window.__press = (i, ms = 90) => new Promise((r) => { buttons[i].pressed = true; setTimeout(() => { buttons[i].pressed = false; setTimeout(r, 90) }, ms) })
    })()`)
    const press = (i: number) => js(`window.__press(${i})`)
    await press(13) // down: first focus
    await press(13)
    await press(13)
    await shot('pad-01-home-focus')
    await press(15)
    await shot('pad-02-moved-right')
    await press(5) // RB: next tab
    await press(5)
    await shot('pad-03-rb-tab')
    await press(3) // Y: search
    await shot('pad-04-search')
    await press(1) // B: close
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, uiScale: 1.25 }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('.tab', 'Settings')
    await clickText('.nav-item', 'Accessibility')
    await shot('pad-05-zoom-125')
    app.quit()
    return
  }
  if (only === 'clip') {
    // Records 2 s of an animated canvas through the real clip pipeline and reports the result.
    const result = await js(`(async () => {
      const c = document.createElement('canvas'); c.width = 1280; c.height = 720
      const g = c.getContext('2d'); let f = 0
      const t = setInterval(() => { g.fillStyle = 'hsl(' + (f++ * 7 % 360) + ',60%,40%)'; g.fillRect(0, 0, 1280, 720) }, 16)
      const stream = c.captureStream(60)
      const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
      const mime = types.find((x) => MediaRecorder.isTypeSupported(x)) || ''
      const ext = mime.startsWith('video/mp4') ? 'mp4' : 'webm'
      const id = await window.nexus.captures.clipBegin(ext)
      const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 8000000 })
      let q = Promise.resolve()
      rec.ondataavailable = (e) => { if (e.data.size) q = q.then(async () => window.nexus.captures.clipChunk(id, new Uint8Array(await e.data.arrayBuffer()))) }
      rec.start(500)
      await new Promise((r) => setTimeout(r, 2200))
      await new Promise((r) => { rec.onstop = r; rec.stop() })
      await q; clearInterval(t)
      const file = await window.nexus.captures.clipEnd(id)
      const list = await window.nexus.captures.list()
      return { mime, file, list: list.map((x) => ({ name: x.name, size: x.size, kind: x.kind })) }
    })()`)
    fs.writeFileSync(path.join(outDir, 'clip.json'), JSON.stringify(result, null, 1))
    app.quit()
    return
  }
  if (only === 'connect') {
    await js(`window.nexus.settings.get().then(s => window.nexus.settings.set({ ...s, onboardingComplete: true, lastSeenVersion: '9.9.9', display: { ...s.display, startFullscreen: false } }))`)
    await js('location.reload()')
    await wait(2500)
    await clickText('button', 'Play')
    await wait(3500)
    await shot('connect-01')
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

/**
 * Development-only demo data so signed-in screens can be reviewed without an account.
 * Active only in unpackaged builds with NEXUS_DEMO=1. All values are obviously fictional.
 */
export function installDemoData(ipcMain: Electron.IpcMain, channels: { authGet: string; consolesList: string; sessionHistory: string; sessionStart?: string; titlesRecent?: string; titlesNowPlaying?: string; titlesFeatures?: string; xboxStatus?: string; friendsList?: string; friendsGames?: string; titlesLookup?: string; titlesAchievements?: string; consolesLaunch?: string; profileGet?: string; consolesInstalled?: string; storeProducts?: string; messagesInbox?: string }): void {
  if (app.isPackaged) return
  const now = Date.now()
  const timeline = Array.from({ length: 60 }, (_, i) => ({ t: now - 3_600_000 + i * 5000, rtt: 92 + Math.round(Math.sin(i / 4) * 6 + (i % 7)), jitter: 2 + (i % 5) * 0.6, loss: i === 31 ? 0.8 : 0.05, kbps: 17000 + Math.round(Math.cos(i / 6) * 2500) }))
  const rec = (id: string, ago: number, rtt: number, score: number, res: string) => ({
    id,
    consoleId: 'DEMO-1',
    consoleName: 'Demo Series X',
    profileId: 'long-distance',
    startedAt: now - ago,
    endedAt: now - ago + 2_400_000,
    endReason: 'user',
    summary: { medianRttMs: rtt, p95RttMs: rtt + 14, medianJitterMs: 3.1, avgBitrateKbps: 17200, lossPct: 0.07, droppedPct: 0.02, resolution: res, codec: 'H264 Main L4.2', candidateType: 'srflx', stabilityScore: score, requestedTier: '1080p', resolutionsSeen: [{ resolution: res, seconds: 2300 }] },
    timeline
  })
  ipcMain.removeHandler(channels.authGet)
  ipcMain.handle(channels.authGet, () => ({ signedIn: true, gamertag: 'DemoPlayer', xuid: '2533274800000000', method: 'xal' }))
  ipcMain.removeHandler(channels.consolesList)
  ipcMain.handle(channels.consolesList, () => ({
    ok: true,
    value: [
      { serverId: 'DEMO-1', name: 'Demo Series X', consoleType: 'XboxSeriesX', powerState: 'On', remotePlayEnabled: true, wakeSupported: true, storage: { total: 1.0e12, free: 3.1e11 } },
      { serverId: 'DEMO-2', name: 'Demo Series S', consoleType: 'XboxSeriesS', powerState: 'ConnectedStandby', remotePlayEnabled: true, wakeSupported: true, storage: { total: 5.0e11, free: 1.2e11 } },
      { serverId: 'DEMO-3', name: 'Demo One X', consoleType: 'XboxOneX', powerState: 'Off', remotePlayEnabled: false, wakeSupported: false }
    ]
  }))
  if (channels.titlesRecent) {
    ipcMain.removeHandler(channels.titlesRecent)
    const names = ['Demo Racer', 'Sample Quest', 'Test Arena', 'Placeholder Kart', 'Example Saga', 'Mock Legends', 'Fictional Drift', 'Pretend Odyssey']
    const titles = names.map((name, i) => ({ titleId: String(1000 + i), name, lastPlayed: now - i * 86_400_000, devices: ['XboxSeries'], progress: i % 3 === 2 ? undefined : (i * 37 + 12) % 101, achievements: i % 3 === 2 ? undefined : { earned: Math.round((((i * 37 + 12) % 101) / 100) * 50), total: 50, gamerscore: Math.round((((i * 37 + 12) % 101) / 100) * 1000), maxGamerscore: 1000 }, image: i % 4 === 3 ? undefined : demoArt(i), productId: `9DEMO${String(i).padStart(7, '0')}` }))
    ipcMain.handle(channels.titlesRecent, () => ({ ok: true, value: titles }))
    if (channels.xboxStatus && process.env.NEXUS_DEMO_XBL_DOWN) {
      ipcMain.removeHandler(channels.xboxStatus)
      ipcMain.handle(channels.xboxStatus, () => ({ ok: true, value: { ok: false, checkedAt: now, issues: [{ service: 'Cloud gaming & remote play', scenarios: ['Remote play'], level: 'Limited' }] } }))
    }
    if (channels.titlesFeatures) {
      ipcMain.removeHandler(channels.titlesFeatures)
      ipcMain.handle(channels.titlesFeatures, () => ({ ok: true, value: [{ id: 'ConsoleGen9Optimized', label: 'Optimized for Xbox Series X|S', kind: 'visual' }, { id: 'Capability4k', label: '4K Ultra HD', kind: 'visual' }, { id: '120fps', label: 'Up to 120 fps', kind: 'visual' }, { id: 'CapabilityHDR', label: 'HDR', kind: 'visual' }, { id: 'DolbyAtmos', label: 'Dolby Atmos', kind: 'audio' }, { id: 'XblOnlineMultiPlayer', label: 'Online multiplayer (2–12)', kind: 'play' }, { id: 'XblCloudSaves', label: 'Cloud saves', kind: 'service' }] }))
    }
    if (channels.titlesNowPlaying) {
      ipcMain.removeHandler(channels.titlesNowPlaying)
      ipcMain.handle(channels.titlesNowPlaying, () => ({ ok: true, value: process.env.NEXUS_DEMO_IDLE ? [] : [{ titleId: '1001', name: 'Sample Quest', detail: 'Chapter 3: The Lighthouse', family: 'series', since: now - 1_500_000 }] }))
    }
    if (channels.titlesLookup) {
      ipcMain.removeHandler(channels.titlesLookup)
      ipcMain.handle(channels.titlesLookup, (_e, id: string) => ({ ok: true, value: titles.find((t) => t.titleId === String(id)) ?? null }))
    }
    if (channels.consolesLaunch) {
      ipcMain.removeHandler(channels.consolesLaunch)
      ipcMain.handle(channels.consolesLaunch, () => ({ ok: true, value: undefined }))
    }
    if (channels.titlesAchievements) {
      ipcMain.removeHandler(channels.titlesAchievements)
      ipcMain.handle(channels.titlesAchievements, (_e, id: string) => ({ ok: true, value: demoAchievements(id) }))
    }
  }
  if (channels.friendsList) {
    ipcMain.removeHandler(channels.friendsList)
    let n = 0
    const f = (gamertag: string, online: boolean, status: string, playing?: string, favorite = false) => ({ xuid: String(9000 + ++n), gamertag, online, favorite, status, playing, gamerscore: 1000 + n * 4321, friendsSince: now - n * 40 * 86_400_000 })
    ipcMain.handle(channels.friendsList, () => ({
      ok: true,
      value: [f('NovaPilot', true, 'Demo Racer', 'Demo Racer', true), f('QuietFalcon', true, 'Test Arena', 'Test Arena'), f('MapleKnight', true, 'Online'), f('Copperleaf', false, 'Last seen 2h ago: Xbox App'), f('SunnyByte', false, 'Last seen 1d ago')]
    }))
  }
  if (channels.friendsGames) {
    ipcMain.removeHandler(channels.friendsGames)
    const names = ['Demo Racer', 'Test Arena', 'Sample Quest', 'Another Game']
    ipcMain.handle(channels.friendsGames, (_e, xuid: string) => ({
      ok: true,
      value: names.map((name, i) => ({ titleId: String(name === 'Another Game' ? 7777 : [1000, 1002, 1001][i]), name, lastPlayed: now - i * 3 * 86_400_000, devices: ['XboxSeries'], image: i === 3 ? undefined : demoArt([0, 2, 1][i]), achievements: { earned: 10 + i * 7 + (Number(xuid) % 5), total: 50, gamerscore: 200 + i * 150, maxGamerscore: 1000 }, progress: 20 + i * 15 }))
    }))
  }
  if (channels.messagesInbox) {
    ipcMain.removeHandler(channels.messagesInbox)
    const p = (xuid: string, gamertag: string) => ({ xuid, gamertag })
    ipcMain.handle(channels.messagesInbox, () => ({
      ok: true,
      value: {
        unread: 2,
        total: 5,
        threads: [
          { id: 'd1', people: [p('9001', 'NovaPilot')], group: false, system: false, text: 'gg! Rematch tonight? I finally beat your lap on the coast track.', from: 'NovaPilot', at: now - 4 * 60_000, unread: true },
          { id: 'd2', people: [p('9002', 'QuietFalcon'), p('9003', 'MapleKnight'), p('9004', 'Copperleaf')], group: true, system: false, text: 'Squad up at 9?', from: 'MapleKnight', at: now - 50 * 60_000, unread: true },
          { id: 'd3', people: [], group: false, system: true, text: 'New this month on Xbox: four games join the library, plus a free weekend.', from: 'xbox', link: { label: "See what's new", url: 'https://www.xbox.com/' }, at: now - 26 * 3_600_000, unread: false },
          { id: 'd4', people: [p('9005', 'SunnyByte')], group: false, system: false, text: 'Thanks for the invite, see you Saturday', from: 'you', at: now - 3 * 86_400_000, unread: false },
          { id: 'd5', people: [p('9100', 'Wanderer42')], group: false, system: false, text: '', from: 'Wanderer42', at: now - 9 * 86_400_000, unread: false }
        ]
      }
    }))
  }
  if (channels.consolesInstalled) {
    ipcMain.removeHandler(channels.consolesInstalled)
    const games = ['Demo Racer', 'Sample Quest', 'Test Arena', 'Placeholder Kart', 'Example Saga', 'Mock Legends', 'Fictional Drift', 'Pretend Odyssey', 'Imaginary Tactics', 'Model Football 26']
    ipcMain.handle(channels.consolesInstalled, () => ({
      ok: true,
      value: [
        ...games.map((name, i) => ({ name, titleId: String(1000 + i), productId: `9DEMO${String(i).padStart(7, '0')}`, isGame: true, sizeBytes: (12 + ((i * 37) % 90)) * 1e9, lastActive: i < 8 ? now - i * 86_400_000 : undefined })),
        { name: 'Demo Video App', titleId: '2001', isGame: false, sizeBytes: 0.3e9 }
      ]
    }))
  }
  if (channels.storeProducts) {
    ipcMain.removeHandler(channels.storeProducts)
    ipcMain.handle(channels.storeProducts, (_e, ids: string[]) => {
      const out: Record<string, unknown> = {}
      for (const id of ids) {
        const i = Number(id.slice(5))
        if (!id.startsWith('9DEMO') || !Number.isFinite(i)) continue
        out[id] = {
          productId: id,
          title: ['Demo Racer', 'Sample Quest', 'Test Arena', 'Placeholder Kart', 'Example Saga', 'Mock Legends', 'Fictional Drift', 'Pretend Odyssey', 'Imaginary Tactics', 'Model Football 26'][i] ?? 'Demo Game',
          shortDescription: 'A fictional game used to preview this page. Nothing here is real.',
          description: 'This is demo text for the game page. In the real app this comes from the public Microsoft Store listing: the story, the modes, what makes the game special.\n\nScreenshots, the developer and the release date also come from the Store.',
          developer: 'Demo Studio',
          publisher: 'Demo Publisher',
          genre: ['Racing & flying', 'Adventure', 'Shooter', 'Racing & flying', 'Role playing', 'Fighting', 'Racing & flying', 'Adventure', 'Strategy', 'Sports'][i] ?? 'Action',
          released: Date.UTC(2024, i % 12, 10),
          hero: demoArt(i, 64),
          boxArt: i % 4 === 3 ? undefined : demoArt(i),
          screenshots: [0, 1, 2, 3].map((k) => demoArt(i + k * 3, 64))
        }
      }
      return { ok: true, value: out }
    })
  }
  if (channels.profileGet) {
    ipcMain.removeHandler(channels.profileGet)
    ipcMain.handle(channels.profileGet, () => ({ ok: true, value: { gamertag: 'DemoPlayer', gamerscore: 24680 } }))
  }
  if (channels.sessionStart) {
    // Demo sessions stay in "connecting" so the connecting screen can be reviewed.
    ipcMain.removeHandler(channels.sessionStart)
    ipcMain.handle(channels.sessionStart, () => new Promise((r) => setTimeout(() => r({ ok: false, error: { code: 'demo', message: 'Demo mode has no console.' } }), 60000)))
  }
  ipcMain.removeHandler(channels.sessionHistory)
  ipcMain.handle(channels.sessionHistory, () => [rec('d1', 3_600_000, 94, 88, '1920x1080'), rec('d2', 86_400_000, 101, 74, '1280x720'), rec('d3', 172_800_000, 2, 97, '1920x1080')])
}

/** Writes a few gradient PNGs into the (dev-redirected) Pictures folder so the Captures screen has content. */
function seedDemoScreenshots(): void {
  const dir = path.join(app.getPath('pictures'), 'Arnav Xbox Streaming')
  fs.mkdirSync(dir, { recursive: true })
  const w = 640
  const h = 360
  const palettes = [[16, 124, 16], [40, 60, 140], [150, 70, 20], [90, 30, 110], [20, 110, 120], [60, 60, 60]]
  palettes.forEach(([r, g, b], i) => {
    const buf = Buffer.alloc(w * h * 4)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const t = (x / w + y / h) / 2
        const o = (y * w + x) * 4
        buf[o] = Math.round(b * (1 - t) + 10 * t) // BGRA
        buf[o + 1] = Math.round(g * (1 - t) + 10 * t)
        buf[o + 2] = Math.round(r * (1 - t) + 10 * t)
        buf[o + 3] = 255
      }
    }
    const png = nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG()
    const games = ['Demo Racer', 'Demo Racer', 'Sample Quest', 'Test Arena', 'Demo Racer', 'Arnav Xbox Streaming']
    const file = path.join(dir, `${games[i]} 2026-12-0${i + 1} 20-00-00.png`)
    fs.writeFileSync(file, png)
    const when = new Date(Date.now() - i * 86_400_000)
    fs.utimesSync(file, when, when)
  })
}

/** Abstract gradient "box art" for demo titles (data: URLs, so nothing is fetched). */
function demoArt(i: number, size = 160): string {
  const hues = [[200, 60, 40], [40, 90, 200], [30, 150, 90], [170, 120, 30], [120, 40, 160], [20, 130, 150], [180, 50, 110], [90, 90, 90]]
  const [r, g, b] = hues[i % hues.length]
  const buf = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4
      const t = (x + y) / (2 * size)
      const ring = Math.abs(Math.hypot(x - size * 0.62, y - size * 0.38) - size * 0.22) < 6 ? 60 : 0
      buf[o] = Math.min(255, Math.round(b * (1 - t) + 15 * t) + ring)
      buf[o + 1] = Math.min(255, Math.round(g * (1 - t) + 15 * t) + ring)
      buf[o + 2] = Math.min(255, Math.round(r * (1 - t) + 15 * t) + ring)
      buf[o + 3] = 255
    }
  return nativeImage.createFromBitmap(buf, { width: size, height: size }).toDataURL()
}

const demoStart = Date.now()
/** Demo achievements for any title (also used by the phone companion in demo mode). */
export function demoAchievements(id: string) {
  const ach = ['First lap', 'Clean sweep', 'Photo finish', 'Night owl', 'Drift king', 'Collector', 'Marathon', 'Perfectionist']
  // NEXUS_DEMO_UNLOCK_AFTER_MS: "Clean sweep" unlocks that long after start (session unlock checks).
  const later = Number(process.env.NEXUS_DEMO_UNLOCK_AFTER_MS ?? 0)
  const done = (i: number) => i % 3 === 0 || (later > 0 && i === 1 && Date.now() - demoStart > later)
  const list = ach.map((name, i) => ({ id: String(i), name, description: done(i) ? 'Done: you did the thing.' : 'Finish a demo race without touching a wall.', unlocked: done(i), unlockedAt: done(i) ? (i === 1 ? Date.now() - 2000 : demoStart - i * 3_600_000) : undefined, gamerscore: [10, 20, 30, 50][i % 4], rarity: [62, 18, 4.2, 0.6, 33, 9, 45, 1.5][i] }))
  const locked = list.filter((a) => !a.unlocked).sort((a, b) => b.rarity - a.rarity)
  const unlocked = list.filter((a) => a.unlocked)
  return { titleId: String(id), earned: unlocked.length, total: list.length, gamerscore: unlocked.reduce((n, a) => n + a.gamerscore, 0), maxGamerscore: list.reduce((n, a) => n + a.gamerscore, 0), list: [...locked, ...unlocked] }
}

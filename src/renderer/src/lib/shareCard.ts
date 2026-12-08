import { nx } from './bridge'
import { formatDuration } from './stats'

export interface CardGame {
  name: string
  image?: string
  minutes: number
  progress?: number
}

export interface CardData {
  gamertag: string
  gamerscore: number
  picture?: string
  /** "#rrggbb" accent for the glow and bars. */
  accent: string
  /** Text colour for highlights that must read on the dark card. */
  accentText: string
  achievements: number
  minutes: number
  games: CardGame[]
}

const W = 1200
const H = 630

/** Loads an Xbox/Store image through the main process (so the canvas stays exportable). */
async function load(url: string | undefined, size: number): Promise<HTMLImageElement | null> {
  if (!url) return null
  const data = await nx().app.imageData(url, size).catch(() => null)
  if (!data) return null
  const img = new Image()
  img.src = data
  try {
    await img.decode()
    return img
  } catch {
    return null
  }
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text
  let t = text
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1)
  return `${t.trimEnd()}…`
}

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

/** Draws a 1200×630 stats card (the size social sites use for previews) and returns it as PNG base64. */
export async function renderStatsCard(d: CardData): Promise<string> {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const css = getComputedStyle(document.documentElement)
  const display = css.getPropertyValue('--font-display').trim() || 'Segoe UI, sans-serif'
  const body = css.getPropertyValue('--font').trim() || 'Segoe UI, sans-serif'
  const [pic, ...arts] = await Promise.all([load(d.picture, 256), ...d.games.slice(0, 3).map((g) => load(g.image, 320))])

  // Background: near-black with the accent glowing from the top left.
  ctx.fillStyle = '#0a0a0a'
  ctx.fillRect(0, 0, W, H)
  const glow = ctx.createRadialGradient(160, 120, 20, 160, 120, 760)
  glow.addColorStop(0, `${d.accent}88`)
  glow.addColorStop(0.45, `${d.accent}22`)
  glow.addColorStop(1, '#0a0a0a00')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)

  // Gamerpic with an accent ring.
  const px = 64
  const py = 64
  const pr = 72
  ctx.save()
  ctx.beginPath()
  ctx.arc(px + pr, py + pr, pr + 6, 0, Math.PI * 2)
  ctx.fillStyle = d.accentText
  ctx.fill()
  ctx.beginPath()
  ctx.arc(px + pr, py + pr, pr, 0, Math.PI * 2)
  ctx.clip()
  ctx.fillStyle = '#222'
  ctx.fillRect(px, py, pr * 2, pr * 2)
  if (pic) ctx.drawImage(pic, px, py, pr * 2, pr * 2)
  else {
    ctx.fillStyle = '#fff'
    ctx.font = `700 64px ${display}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(d.gamertag.slice(0, 1).toUpperCase(), px + pr, py + pr + 4)
  }
  ctx.restore()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'

  // Name and Gamerscore.
  const tx = px + pr * 2 + 40
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 60px ${display}`
  ctx.fillText(fit(ctx, d.gamertag, W - tx - 64), tx, 128)
  ctx.font = `700 40px ${display}`
  ctx.fillStyle = d.accentText
  const gs = d.gamerscore.toLocaleString()
  ctx.fillText(gs, tx, 186)
  const gsw = ctx.measureText(gs).width
  ctx.font = `600 18px ${body}`
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.fillText('GAMERSCORE', tx + gsw + 14, 184)

  // Two headline figures.
  const figures: [string, string][] = [
    [formatDuration(d.minutes * 60_000), 'played in your recent games'],
    [d.achievements.toLocaleString(), 'achievements unlocked in recent games']
  ]
  let fx = 64
  for (const [big, small] of figures) {
    ctx.font = `700 34px ${display}`
    ctx.fillStyle = '#fff'
    ctx.fillText(big, fx, 288)
    const bw = ctx.measureText(big).width
    ctx.font = `500 17px ${body}`
    ctx.fillStyle = 'rgba(255,255,255,0.62)'
    ctx.fillText(small, fx, 314)
    fx += Math.max(bw, ctx.measureText(small).width) + 64
  }

  // Top games by playtime.
  const gw = 340
  const gap = 26
  d.games.slice(0, 3).forEach((g, i) => {
    const x = 64 + i * (gw + gap)
    const y = 360
    rounded(ctx, x, y, gw, 200, 18)
    ctx.fillStyle = 'rgba(255,255,255,0.06)'
    ctx.fill()
    const art = arts[i]
    ctx.save()
    rounded(ctx, x + 14, y + 14, 120, 120, 12)
    ctx.clip()
    ctx.fillStyle = '#262626'
    ctx.fillRect(x + 14, y + 14, 120, 120)
    if (art) ctx.drawImage(art, x + 14, y + 14, 120, 120)
    ctx.restore()
    ctx.fillStyle = '#fff'
    ctx.font = `700 21px ${display}`
    const lines = wrap(ctx, g.name, gw - 166, 3)
    lines.forEach((l, li) => ctx.fillText(l, x + 150, y + 42 + li * 26))
    ctx.font = `600 17px ${body}`
    ctx.fillStyle = 'rgba(255,255,255,0.72)'
    ctx.fillText(`${formatDuration(g.minutes * 60_000)} played`, x + 14, y + 168)
    if (g.progress !== undefined) {
      const bx = x + 14
      const by = y + 180
      rounded(ctx, bx, by, gw - 28, 6, 3)
      ctx.fillStyle = 'rgba(255,255,255,0.12)'
      ctx.fill()
      rounded(ctx, bx, by, Math.max(6, ((gw - 28) * g.progress) / 100), 6, 3)
      ctx.fillStyle = d.accentText
      ctx.fill()
      ctx.font = `700 15px ${body}`
      ctx.fillStyle = d.accentText
      const pct = `${g.progress}%`
      ctx.fillText(pct, x + gw - 14 - ctx.measureText(pct).width, y + 168)
    }
  })

  // Footer.
  ctx.font = `600 16px ${body}`
  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  const foot = 'Arnav Xbox Streaming'
  ctx.fillText(foot, W - 64 - ctx.measureText(foot).width, H - 30)

  return canvas.toDataURL('image/png').split(',')[1]
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number, maxLines: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (ctx.measureText(next).width <= max) cur = next
    else {
      if (cur) lines.push(cur)
      cur = w
    }
    if (lines.length === maxLines) break
  }
  if (lines.length < maxLines && cur) lines.push(cur)
  if (lines.length === maxLines && words.join(' ') !== lines.join(' ')) lines[maxLines - 1] = fit(ctx, lines[maxLines - 1] + '…', max)
  return lines.slice(0, maxLines)
}

export interface SessionCardData {
  game: string | null
  image?: string
  /** "Smooth session", "Mostly smooth"… */
  verdict: string
  durationMs: number
  resolution: string
  rttMs: number | null
  stability: number | null
  accent: string
  accentText: string
  /** Achievements unlocked during the session. */
  unlocks?: { count: number; gamerscore: number }
}

/** A 1200×630 card for one stream: the game, how long, and how well it streamed. PNG base64. */
export async function renderSessionCard(d: SessionCardData): Promise<string> {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const css = getComputedStyle(document.documentElement)
  const display = css.getPropertyValue('--font-display').trim() || 'Segoe UI, sans-serif'
  const body = css.getPropertyValue('--font').trim() || 'Segoe UI, sans-serif'
  const art = await load(d.image, 480)

  ctx.fillStyle = '#0a0a0a'
  ctx.fillRect(0, 0, W, H)
  // The game's art, blurred and dimmed, as the backdrop; the accent glow if there is none.
  if (art) {
    ctx.save()
    ctx.filter = 'blur(40px) brightness(0.45) saturate(1.3)'
    ctx.drawImage(art, -80, -80, W + 160, W + 160)
    ctx.restore()
  }
  const glow = ctx.createRadialGradient(W - 200, H, 20, W - 200, H, 800)
  glow.addColorStop(0, `${d.accent}66`)
  glow.addColorStop(1, '#0a0a0a00')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  ctx.fillRect(0, 0, W, H)

  // Box art.
  const bx = 64
  const by = 85
  const bs = 460
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.6)'
  ctx.shadowBlur = 40
  ctx.shadowOffsetY = 16
  rounded(ctx, bx, by, bs, bs, 22)
  ctx.fillStyle = '#1e1e1e'
  ctx.fill()
  ctx.restore()
  ctx.save()
  rounded(ctx, bx, by, bs, bs, 22)
  ctx.clip()
  if (art) ctx.drawImage(art, bx, by, bs, bs)
  else {
    ctx.fillStyle = '#fff'
    ctx.font = `800 160px ${display}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText((d.game ?? 'X').slice(0, 1).toUpperCase(), bx + bs / 2, by + bs / 2 + 8)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
  }
  ctx.restore()

  // Text column.
  const tx = bx + bs + 56
  const tw = W - tx - 64
  ctx.font = `700 16px ${body}`
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.fillText('STREAMED FROM MY XBOX', tx, 128)
  ctx.font = `700 50px ${display}`
  ctx.fillStyle = '#fff'
  const lines = wrap(ctx, d.game ?? 'My Xbox', tw, 2)
  lines.forEach((l, i) => ctx.fillText(l, tx, 186 + i * 56))
  const after = 186 + (lines.length - 1) * 56
  ctx.font = `700 26px ${display}`
  ctx.fillStyle = d.accentText
  const verdictLine = d.unlocks?.count ? `${d.verdict} · ${d.unlocks.count} achievement${d.unlocks.count === 1 ? '' : 's'} (+${d.unlocks.gamerscore} G)` : d.verdict
  ctx.fillText(fit(ctx, verdictLine, tw), tx, after + 50)

  const stats: [string, string][] = [
    [formatDuration(d.durationMs), 'played'],
    [d.resolution.replace('x', '×'), 'picture'],
    [d.rttMs === null ? '—' : `${Math.round(d.rttMs)} ms`, 'round trip'],
    [d.stability === null ? '—' : String(d.stability), 'stability']
  ]
  stats.forEach(([big, small], i) => {
    const x = tx + (i % 2) * (tw / 2)
    const y = after + 130 + Math.floor(i / 2) * 104
    ctx.font = `700 40px ${display}`
    ctx.fillStyle = '#fff'
    ctx.fillText(big, x, y)
    ctx.font = `500 17px ${body}`
    ctx.fillStyle = 'rgba(255,255,255,0.65)'
    ctx.fillText(small, x, y + 28)
  })

  ctx.font = `600 16px ${body}`
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  const foot = 'Arnav Xbox Streaming'
  ctx.fillText(foot, W - 64 - ctx.measureText(foot).width, H - 30)
  return canvas.toDataURL('image/png').split(',')[1]
}

/** Saves a card to Captures and copies it; resolves to whether it was copied. */
export async function saveCard(b64: string, title: string): Promise<boolean> {
  const saved = await nx().app.saveScreenshot(b64, title)
  if (!saved.ok) throw new Error(saved.error.message)
  // Windows paths use backslashes.
  return nx().captures.copy(saved.value.split(/[\\/]/).pop()!)
}

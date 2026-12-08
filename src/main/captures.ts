import { app, clipboard, ClipboardItem, net, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { CaptureFile } from '../shared/types'
import { logger } from './log'

const log = logger('captures')
const FOLDER = 'Arnav Xbox Streaming'

export const screenshotDir = () => path.join(app.getPath('pictures'), FOLDER)
export const clipDir = () => path.join(app.getPath('videos'), FOLDER)

/** Only plain file names the app itself creates are ever served or deleted. */
export function isSafeCaptureName(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,120}\.(png|webm|mp4)$/.test(name) && !name.includes('..')
}

const kindOf = (name: string): CaptureFile['kind'] => (name.endsWith('.png') ? 'screenshot' : 'clip')
const dirOf = (name: string) => (kindOf(name) === 'screenshot' ? screenshotDir() : clipDir())

export function listCaptures(): CaptureFile[] {
  const out: CaptureFile[] = []
  for (const dir of [screenshotDir(), clipDir()]) {
    let names: string[] = []
    try {
      names = fs.readdirSync(dir)
    } catch {
      continue
    }
    for (const name of names) {
      if (!isSafeCaptureName(name)) continue
      try {
        const st = fs.statSync(path.join(dir, name))
        if (!st.isFile() || st.size === 0) continue
        out.push({ name, kind: kindOf(name), size: st.size, modified: st.mtimeMs, url: `nexus-capture://file/${encodeURIComponent(name)}` })
      } catch {
        /* vanished */
      }
    }
  }
  return out.sort((a, b) => b.modified - a.modified)
}

/** Handler for nexus-capture://file/<name> (supports range requests for video seeking). */
export async function serveCapture(req: Request): Promise<Response> {
  const name = decodeURIComponent(new URL(req.url).pathname.replace(/^\//, ''))
  if (!isSafeCaptureName(name)) return new Response(null, { status: 404 })
  const file = path.join(dirOf(name), name)
  if (!fs.existsSync(file)) return new Response(null, { status: 404 })
  return net.fetch(pathToFileURL(file).toString(), { headers: req.headers })
}

export async function deleteCapture(name: string): Promise<void> {
  if (!isSafeCaptureName(name)) throw new Error('Invalid file')
  await shell.trashItem(path.join(dirOf(name), name)) // Recycle Bin, so it can be restored
}

/** Puts a screenshot on the clipboard as an image (paste straight into chat apps). */
export async function copyCapture(name: string): Promise<boolean> {
  if (!isSafeCaptureName(name) || !name.endsWith('.png')) return false
  try {
    const png = await fs.promises.readFile(path.join(dirOf(name), name))
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }) })])
    return true
  } catch (e) {
    log.warn(`Copy failed: ${(e as Error).message}`)
    return false
  }
}

export function revealCapture(name: string | null): void {
  if (name && isSafeCaptureName(name)) shell.showItemInFolder(path.join(dirOf(name), name))
  else {
    fs.mkdirSync(screenshotDir(), { recursive: true })
    void shell.openPath(screenshotDir())
  }
}

// ---------------------------------------------------------------- clip recording (chunked)

const open = new Map<string, { stream: fs.WriteStream; file: string; bytes: number }>()
const MAX_CLIP_BYTES = 8 * 1024 * 1024 * 1024 // 8 GB safety cap

export function clipBegin(ext: 'mp4' | 'webm'): string {
  fs.mkdirSync(clipDir(), { recursive: true })
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)
  const name = `Arnav-Xbox-Streaming-${stamp}.${ext}`
  const file = path.join(clipDir(), name)
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  open.set(id, { stream: fs.createWriteStream(file), file, bytes: 0 })
  log.info(`Recording clip ${name}`)
  return id
}

export function clipChunk(id: string, chunk: Uint8Array): void {
  const c = open.get(id)
  if (!c || !(chunk instanceof Uint8Array)) return
  c.bytes += chunk.byteLength
  if (c.bytes > MAX_CLIP_BYTES) return
  c.stream.write(Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength))
}

export function clipEnd(id: string): Promise<string | null> {
  const c = open.get(id)
  open.delete(id)
  if (!c) return Promise.resolve(null)
  return new Promise((resolve) =>
    c.stream.end(() => {
      log.info(`Clip saved (${Math.round(c.bytes / 1e6)} MB)`)
      if (c.bytes === 0) {
        fs.rmSync(c.file, { force: true })
        resolve(null)
      } else resolve(c.file)
    })
  )
}

export function closeAllClips(): void {
  for (const id of [...open.keys()]) void clipEnd(id)
}

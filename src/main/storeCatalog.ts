import { request } from './http'
import type { GameDetails } from '../shared/types'

/**
 * Public Microsoft Store catalog (no sign-in): game art, screenshots and descriptions for game pages
 * and the console library. Only public product IDs are sent.
 */
const STORE_ID = /^[0-9A-Z]{12}$/
const cache = new Map<string, { at: number; value: GameDetails | null }>()

interface RawImage {
  ImagePurpose?: string
  Uri?: string
  Width?: number
  Height?: number
}
interface RawProduct {
  ProductId?: string
  ProductKind?: string
  LocalizedProperties?: {
    ProductTitle?: string
    ShortTitle?: string
    ShortDescription?: string
    ProductDescription?: string
    DeveloperName?: string
    PublisherName?: string
    Images?: RawImage[]
  }[]
  Properties?: { Category?: string }
  MarketProperties?: { OriginalReleaseDate?: string }[]
}

const https = (u?: string) => {
  if (!u) return undefined
  const url = u.startsWith('//') ? `https:${u}` : u.replace(/^http:/i, 'https:')
  return /^https:\/\/store-images\.s-microsoft\.com\//i.test(url) ? url : undefined
}

/** Turns a catalog product into GameDetails. Exported for tests. */
export function parseProduct(p: RawProduct): GameDetails | null {
  const lp = p.LocalizedProperties?.[0]
  if (!p.ProductId || !lp?.ProductTitle) return null
  const imgs = lp.Images ?? []
  const pick = (...purposes: string[]) => {
    for (const purpose of purposes) {
      const hit = imgs.filter((i) => i.ImagePurpose === purpose).sort((a, b) => (b.Width ?? 0) - (a.Width ?? 0))[0]
      const url = https(hit?.Uri)
      if (url) return url
    }
    return undefined
  }
  const release = Date.parse(p.MarketProperties?.[0]?.OriginalReleaseDate ?? '')
  const long = (lp.ProductDescription ?? '').replace(/\r/g, '').trim()
  return {
    productId: p.ProductId,
    title: lp.ProductTitle.replace(/\s+(Standard|Standard Edition)$/i, '').slice(0, 140),
    shortDescription: (lp.ShortDescription ?? '').slice(0, 400) || undefined,
    description: long ? long.slice(0, 1600) : undefined,
    developer: lp.DeveloperName?.slice(0, 120) || undefined,
    publisher: lp.PublisherName?.slice(0, 120) || undefined,
    genre: p.Properties?.Category?.slice(0, 60) || undefined,
    // The Store uses far-future placeholder dates (year 9998) for unannounced releases.
    released: Number.isFinite(release) && release > 0 && release < Date.now() + 2 * 365 * 86_400_000 ? release : undefined,
    hero: pick('SuperHeroArt', 'TitledHeroArt', 'Screenshot'),
    titledHero: pick('TitledHeroArt', 'SuperHeroArt'),
    boxArt: pick('BoxArt', 'Poster', 'FeaturePromotionalSquareArt', 'Tile', 'Logo'),
    kind: /^game$/i.test(p.ProductKind ?? '') ? 'game' : p.ProductKind ? 'app' : undefined,
    // Each screenshot is listed once per platform (Desktop and Xbox) with the same address.
    screenshots: [
      ...new Set(
        imgs
          .filter((i) => i.ImagePurpose === 'Screenshot')
          .map((i) => https(i.Uri))
          .filter((u): u is string => !!u)
      )
    ].slice(0, 12)
  }
}

/** Details for up to 20 product IDs per request; results cached for an hour. */
export async function storeProducts(ids: string[], market = 'US', language = 'en-US'): Promise<Record<string, GameDetails>> {
  const out: Record<string, GameDetails> = {}
  const wanted = [...new Set(ids.filter((id) => STORE_ID.test(id)))]
  const missing: string[] = []
  for (const id of wanted) {
    const hit = cache.get(id)
    if (hit && Date.now() - hit.at < 3_600_000) {
      if (hit.value) out[id] = hit.value
    } else missing.push(id)
  }
  for (let i = 0; i < missing.length; i += 20) {
    const batch = missing.slice(i, i + 20)
    const res = await request<{ Products?: RawProduct[] }>(
      `https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${batch.join(',')}&market=${encodeURIComponent(market)}&languages=${encodeURIComponent(language)}`
    )
    const found = new Map<string, GameDetails>()
    for (const p of res.json?.Products ?? []) {
      const d = parseProduct(p)
      if (d) found.set(d.productId, d)
    }
    for (const id of batch) {
      const d = found.get(id) ?? null
      cache.set(id, { at: Date.now(), value: d })
      if (d) out[id] = d
    }
  }
  return out
}

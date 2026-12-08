import { useEffect, useState } from 'react'
import type { TitleInfo } from '../../../shared/types'
import { nx } from '../lib/bridge'
import { artUrl } from '../lib/text'
import { accentPalette } from '../lib/accent'

const KEY = 'nx.gameAccent'

/** Applies (or clears) the game theme colour app-wide as --game-accent / --game-accent-rgb. */
export function setGameAccent(hex: string | null): void {
  const root = document.documentElement.style
  if (!hex) {
    root.removeProperty('--game-accent')
    root.removeProperty('--game-accent-rgb')
    root.removeProperty('--game-accent-text')
    localStorage.removeItem(KEY)
    return
  }
  const n = parseInt(hex.slice(1), 16)
  root.setProperty('--game-accent', hex)
  root.setProperty('--game-accent-rgb', `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`)
  // Text in the game's colour, lightened where needed to stay readable (WCAG AA).
  const text = accentPalette(hex)?.text
  if (text) root.setProperty('--game-accent-text', text)
  localStorage.setItem(KEY, hex)
}

/** The last theme colour, applied at startup so the interface doesn't flash back to neutral. */
export function restoreGameAccent(): void {
  const hex = localStorage.getItem(KEY)
  if (hex && /^#[0-9a-f]{6}$/i.test(hex)) setGameAccent(hex)
}

/**
 * Xbox-dashboard style ambience on Home: the game you last played as a slow, blurred, drifting
 * backdrop, and its colour tinting the interface. Off with Settings › Display › Theme from your game.
 */
export function GameAmbience({ game, enabled }: { game: TitleInfo | null; enabled: boolean }) {
  const [shown, setShown] = useState<string | null>(null)
  useEffect(() => {
    if (!enabled) {
      setGameAccent(null)
      return
    }
    if (!game?.image) return
    let live = true
    void nx()
      .titles.color(game.image)
      .then((c) => live && setGameAccent(c))
    return () => {
      live = false
    }
  }, [game?.image, enabled])
  if (!enabled || !game?.image) return null
  const src = artUrl(game.image, 480)
  return (
    <div className="ambience" aria-hidden>
      <img key={src} src={src} alt="" className={shown === src ? 'in' : ''} onLoad={() => setShown(src)} />
      <div className="ambience-fade" />
    </div>
  )
}

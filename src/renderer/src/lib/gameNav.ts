import { withViewTransition } from './transition'
import type { GameRef, useStore } from './store'

type Store = ReturnType<typeof useStore>

/** Stable key used to find a game's art again when returning from its page. */
export const gameKey = (g: { titleId?: string; productId?: string; name: string }) => g.titleId ?? g.productId ?? g.name

/** Opens a game's page; the art that was picked glides into the page's hero. */
export function openGame(s: Store, ref: GameRef, art?: HTMLElement | null): void {
  withViewTransition(
    () => {
      s.setGame({ ...ref, from: s.route })
      s.navigate('game')
    },
    art,
    'game-art'
  )
}

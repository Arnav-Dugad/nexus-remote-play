import { flushSync } from 'react-dom'

type VTDocument = Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } }

/**
 * Runs a navigation as a shared-element view transition: `shared` (the art the user picked) morphs
 * into the element on the new page that carries the same view-transition-name. Falls back to an
 * instant update without View Transitions support or with Reduce motion on.
 */
export function withViewTransition(update: () => void, shared?: HTMLElement | null, name = 'game-art', after?: () => HTMLElement | null): void {
  const doc = document as VTDocument
  if (!doc.startViewTransition || document.documentElement.dataset.reducedMotion === 'true') {
    update()
    return
  }
  if (shared) shared.style.viewTransitionName = name
  const t = doc.startViewTransition(() => {
    if (shared) shared.style.viewTransitionName = ''
    flushSync(update)
    const target = after?.()
    if (target) target.style.viewTransitionName = name
  })
  void t.finished.then(() => {
    const target = after?.()
    if (target) target.style.viewTransitionName = ''
  })
}

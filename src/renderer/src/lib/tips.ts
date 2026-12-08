import type { Route } from './store'

export interface Tip {
  id: string
  text: string
  /** Optional button: a page to open. */
  action?: { label: string; route: Route; section?: string }
}

/** Short tips for features that live behind a shortcut or a setting. */
export const TIPS: Tip[] = [
  { id: 'mini', text: 'Press F3 while streaming to shrink the game into a small window that stays on top.' },
  { id: 'search', text: 'Press Ctrl+K (or Y on a controller) to search: games, friends, settings and actions.' },
  { id: 'osk', text: 'On a controller, press A on any search box to type with the on-screen keyboard.' },
  { id: 'record', text: 'Turn on Record that and press F6 to save the last moments of a stream as a clip.', action: { label: 'Settings', route: 'settings', section: 'general' } },
  { id: 'accent', text: 'Make the app yours: use your Xbox profile colour as the accent.', action: { label: 'Display settings', route: 'settings', section: 'display' } },
  { id: 'easy', text: 'Profile lists easy wins: locked achievements most players already have.', action: { label: 'Open Profile', route: 'profile' } },
  { id: 'friends', text: 'Get a notification when your favourite friends come online.', action: { label: 'Friends', route: 'friends' } },
  { id: 'netmode', text: 'Game network mode puts Wi-Fi and Windows into their best settings while you stream, and puts them back afterwards.', action: { label: 'Settings', route: 'settings', section: 'general' } },
  { id: 'other-pcs', text: 'Moving to another PC? Export your whole setup and import it there.', action: { label: 'Other PCs', route: 'settings', section: 'transfer' } }
]

/** The next tip not yet dismissed, in order; null when all have been seen. */
export function nextTip(dismissed: string[]): Tip | null {
  return TIPS.find((t) => !dismissed.includes(t.id)) ?? null
}

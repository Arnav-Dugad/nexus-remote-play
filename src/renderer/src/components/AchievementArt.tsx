import type { AchievementInfo } from '../../../shared/types'
import { artUrl } from '../lib/text'
import { Glyph } from './Glyph'

/**
 * An achievement's picture when Xbox Live has one; otherwise a Fluent icon that says its state:
 * a padlock while locked, a gold trophy once unlocked, a ribbon with a star for rare unlocks.
 */
export function AchievementArt({ a, size = 18, px = 96 }: { a: Pick<AchievementInfo, 'icon' | 'unlocked' | 'rarity'>; size?: number; px?: number }) {
  if (a.icon) return <img src={artUrl(a.icon, px)} alt="" loading="lazy" />
  if (!a.unlocked) return <Glyph name="lock-closed-regular" size={size} style={{ color: 'var(--text-3)' }} />
  return <Glyph name={a.rarity !== undefined && a.rarity < 5 ? 'ribbon-star-color' : 'trophy-color'} size={size + 2} />
}

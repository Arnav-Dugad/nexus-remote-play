import type { CSSProperties } from 'react'
import { GLYPHS, type GlyphName } from './glyphs'

/**
 * An icon from the bundled Fluent UI / Material Design set (see glyphs.ts). Monochrome ones take the
 * text colour; "-color" ones keep their own colours. The markup is static, from the repository.
 */
export function Glyph({ name, size = 18, style, className, label }: { name: GlyphName; size?: number; style?: CSSProperties; className?: string; label?: string }) {
  const g = GLYPHS[name]
  return (
    <svg
      width={size}
      height={size}
      viewBox={g.viewBox}
      fill="currentColor"
      className={`glyph ${className ?? ''}`}
      style={style}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      dangerouslySetInnerHTML={{ __html: g.body }}
    />
  )
}

export type { GlyphName }

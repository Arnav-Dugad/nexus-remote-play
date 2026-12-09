import { useInputMode } from '../hooks/useGamepadNav'
import { Glyph, type GlyphName } from './Glyph'

type PadButton = 'A' | 'B' | 'X' | 'Y' | 'LB' | 'RB' | 'LT' | 'RT' | 'RS' | 'View' | 'Menu'

const GLYPH_FOR: Partial<Record<PadButton, GlyphName>> = {
  A: 'game-controller-button-a-filled',
  B: 'game-controller-button-b-filled',
  X: 'game-controller-button-x-filled',
  Y: 'game-controller-button-y-filled',
  LB: 'game-controller-bumper-left-filled',
  RB: 'game-controller-bumper-right-filled',
  LT: 'game-controller-trigger-left-filled',
  RT: 'game-controller-trigger-right-filled',
  View: 'controller-view',
  Menu: 'controller-menu'
}

/** A controller button the way Xbox shows it: coloured A/B/X/Y discs, bumper and trigger shapes. */
export function PadGlyph({ b, size = 22 }: { b: PadButton; size?: number }) {
  const g = GLYPH_FOR[b]
  if (!g)
    return (
      <span className="pad-glyph pill" role="img" style={{ height: size, fontSize: size * 0.45 }} aria-label={b}>
        {b}
      </span>
    )
  return (
    <span className={`pad-glyph g ${b.toLowerCase()}`} role="img" aria-label={`${b} button`}>
      <Glyph name={g} size={b.length === 1 ? size : size * 1.15} />
    </span>
  )
}

/** Bottom-right legend of what each controller button does; only shown while using a controller. */
export function ButtonHints() {
  const mode = useInputMode()
  return (
    <aside className={`button-hints ${mode === 'pad' ? 'show' : ''}`} aria-hidden={mode !== 'pad'} aria-label="Controller buttons">
      <span>
        <PadGlyph b="A" /> Select
      </span>
      <span>
        <PadGlyph b="B" /> Back
      </span>
      <span>
        <PadGlyph b="Y" /> Search
      </span>
      <span>
        <PadGlyph b="LB" /> <PadGlyph b="RB" /> Switch tab
      </span>
      <span>
        <PadGlyph b="RS" /> Scroll
      </span>
    </aside>
  )
}

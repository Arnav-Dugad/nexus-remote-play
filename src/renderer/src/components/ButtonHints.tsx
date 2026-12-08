import { useInputMode } from '../hooks/useGamepadNav'

type Glyph = 'A' | 'B' | 'X' | 'Y' | 'LB' | 'RB' | 'RS'

/** A controller button drawn the way the console shows it: a dark disc with a coloured letter, or a bumper pill. */
export function PadGlyph({ b, size = 22 }: { b: Glyph; size?: number }) {
  if (b === 'LB' || b === 'RB' || b === 'RS') {
    return (
      <span className="pad-glyph pill" style={{ height: size, fontSize: size * 0.45 }} aria-label={b}>
        {b}
      </span>
    )
  }
  return (
    <span className={`pad-glyph face ${b.toLowerCase()}`} style={{ width: size, height: size, fontSize: size * 0.55 }} aria-label={`${b} button`}>
      {b}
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

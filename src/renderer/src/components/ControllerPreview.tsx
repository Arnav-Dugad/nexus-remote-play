import { useEffect, useState } from 'react'
import { controllerName } from '../../../engine/input/inputManager'
import { mapStandardGamepad } from '../../../engine/input/mapping'
import type { GamepadState } from '../../../engine/protocol/inputPacket'
import { useStore } from '../lib/store'
import { ControllerDiagram } from './Artwork'
import { Glyph } from './Glyph'

/** The controller as it is right now: press anything and it lights up on the drawing. */
export function ControllerPreview() {
  const { settings } = useStore()
  const [state, setState] = useState<GamepadState | null>(null)
  const [name, setName] = useState<string | null>(null)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      // Development checks can drive the drawing without a controller (window.__fakePad).
      const fake = (window as unknown as { __fakePad?: GamepadState }).__fakePad
      const pad = navigator.getGamepads().find((g) => g?.connected) ?? null
      if (fake) {
        setState(fake)
        setName('Xbox Wireless Controller')
      } else if (pad) {
        setState(mapStandardGamepad(pad, 0, settings.controller))
        setName(controllerName(pad.id))
      } else {
        setState(null)
        setName(null)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [settings.controller])
  return (
    <div className="controller-preview">
      <ControllerDiagram state={state} width={520} />
      <span className={`controller-status ${name ? 'on' : ''}`}>
        <Glyph name={name ? 'xbox-controller-filled' : 'xbox-controller-error-regular'} size={18} />
        {name ? `${name} · press anything to see it here` : 'Connect a controller by USB, Bluetooth or the Xbox Wireless Adapter'}
      </span>
    </div>
  )
}

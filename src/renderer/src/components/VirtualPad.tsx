import { useCallback, useEffect, useRef } from 'react'
import { ButtonBit, type XboxButton } from '../../../engine/protocol/inputPacket'
import { Icon } from './Icon'

/**
 * On-screen controller for game menus: hold a button with the mouse (or touch) to press it on the
 * console as controller 1. Several buttons can be held at once with touch.
 */
export function VirtualPad({ onChange, onClose }: { onChange: (mask: number) => void; onClose: () => void }) {
  const held = useRef(new Map<number, number>()) // pointerId -> bit
  const emit = useCallback(() => {
    let mask = 0
    for (const bit of held.current.values()) mask |= bit
    onChange(mask)
  }, [onChange])
  const root = useRef<HTMLDivElement>(null)
  const release = useCallback(
    (pointerId?: number) => {
      if (pointerId === undefined) held.current.clear()
      else if (!held.current.delete(pointerId)) return
      if (pointerId === undefined || held.current.size === 0) root.current?.querySelectorAll('.vp-btn.down').forEach((el) => el.classList.remove('down'))
      emit()
    },
    [emit]
  )
  // A held button must never stick: any pointer-up on the page, or the window losing focus, lets go.
  useEffect(() => {
    const up = (e: PointerEvent) => release(e.pointerId)
    const mouseUp = () => held.current.size && release()
    const blur = () => release()
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', up, true)
    window.addEventListener('mouseup', mouseUp, true)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', up, true)
      window.removeEventListener('mouseup', mouseUp, true)
      window.removeEventListener('blur', blur)
      held.current.clear()
      onChange(0)
    }
  }, [onChange, release])

  const btn = (b: XboxButton, label: React.ReactNode, cls: string, aria: string) => (
    <button
      type="button"
      className={`vp-btn ${cls}`}
      aria-label={aria}
      onPointerDown={(e) => {
        e.preventDefault()
        e.stopPropagation()
        e.currentTarget.setPointerCapture(e.pointerId)
        e.currentTarget.classList.add('down')
        held.current.set(e.pointerId, ButtonBit[b])
        emit()
      }}
      onPointerUp={(e) => {
        e.currentTarget.classList.remove('down')
        release(e.pointerId)
      }}
      onLostPointerCapture={(e) => {
        e.currentTarget.classList.remove('down')
        release(e.pointerId)
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {label}
    </button>
  )

  return (
    <div ref={root} className="vpad" role="group" aria-label="On-screen controller" onMouseDown={(e) => e.stopPropagation()}>
      <div className="vp-top">
        {btn('LeftShoulder', 'LB', 'pill', 'Left bumper')}
        {btn('View', <span className="vp-view" />, 'small', 'View')}
        {btn('Nexus', <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M7.5 7.5l9 9M16.5 7.5l-9 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>, 'small guide', 'Xbox button')}
        {btn('Menu', <span className="vp-menu" />, 'small', 'Menu')}
        {btn('RightShoulder', 'RB', 'pill', 'Right bumper')}
      </div>
      <div className="vp-main">
        <div className="vp-dpad">
          {btn('DPadUp', '▲', 'd up', 'D-pad up')}
          {btn('DPadLeft', '◀', 'd left', 'D-pad left')}
          {btn('DPadRight', '▶', 'd right', 'D-pad right')}
          {btn('DPadDown', '▼', 'd down', 'D-pad down')}
        </div>
        <div className="vp-face">
          {btn('Y', 'Y', 'face y', 'Y')}
          {btn('X', 'X', 'face x', 'X')}
          {btn('B', 'B', 'face b', 'B')}
          {btn('A', 'A', 'face a', 'A')}
        </div>
      </div>
      <button type="button" className="vp-close" aria-label="Hide on-screen controller" onClick={onClose}>
        <Icon name="close" size={14} />
      </button>
    </div>
  )
}

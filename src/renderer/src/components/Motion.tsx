import { useEffect, useRef } from 'react'

const reduced = () => document.documentElement.dataset.reducedMotion === 'true'

/**
 * Gliding focus: with a controller or the keyboard, a single outline springs from one control to the
 * next (like the Xbox dashboard) instead of jumping. Mouse users never see it.
 */
export function FocusGlider({ enabled }: { enabled: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const glider = ref.current
    if (!enabled || !glider) return
    let target: HTMLElement | null = null
    let keyboard = false
    const visible = () => document.documentElement.dataset.input === 'pad' || keyboard
    const place = (instant = false) => {
      if (!target || !target.isConnected || !visible()) {
        glider.style.opacity = '0'
        document.documentElement.dataset.glider = 'off'
        return
      }
      const r = target.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) {
        glider.style.opacity = '0'
        return
      }
      const radius = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 8
      if (instant || reduced()) glider.style.transition = 'none'
      glider.style.transform = `translate(${r.left - 5}px, ${r.top - 5}px)`
      glider.style.width = `${r.width + 10}px`
      glider.style.height = `${r.height + 10}px`
      glider.style.borderRadius = `${radius + 5}px`
      glider.style.opacity = '1'
      document.documentElement.dataset.glider = 'on'
      if (instant || reduced()) {
        void glider.offsetWidth
        glider.style.transition = ''
      }
    }
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement
      const first = !target || glider.style.opacity !== '1'
      target = el === document.body ? null : el
      place(first)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab' || e.key.startsWith('Arrow')) keyboard = true
    }
    const onPointer = () => {
      keyboard = false
      place()
    }
    let raf = 0
    const onMove = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => place(true))
    }
    document.addEventListener('focusin', onFocus)
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    const watch = setInterval(() => place(), 400) // follows layout changes (stagger animations, panels)
    return () => {
      document.removeEventListener('focusin', onFocus)
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('scroll', onMove, true)
      window.removeEventListener('resize', onMove)
      clearInterval(watch)
      cancelAnimationFrame(raf)
      document.documentElement.dataset.glider = 'off'
    }
  }, [enabled])
  return <div ref={ref} className="focus-glider" aria-hidden />
}

const TILT = '.tile, .game .art, .lib-art, .capture, .game-shot, .closest-card'

/** Gentle 3D tilt with a light sheen on game art and cards, following a real mouse only. */
export function useTilt(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return
    let current: HTMLElement | null = null
    let raf = 0
    const reset = (el: HTMLElement | null) => {
      if (!el) return
      el.classList.remove('tilting')
      el.style.removeProperty('--tilt')
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || reduced() || document.documentElement.dataset.input === 'pad') return
      const el = (e.target as Element | null)?.closest?.(TILT) as HTMLElement | null
      if (el !== current) {
        reset(current)
        current = el
      }
      if (!el) return
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect()
        const x = (e.clientX - r.left) / r.width
        const y = (e.clientY - r.top) / r.height
        el.classList.add('tilting')
        el.style.setProperty('--tilt', `perspective(900px) rotateX(${((0.5 - y) * 7).toFixed(2)}deg) rotateY(${((x - 0.5) * 9).toFixed(2)}deg) scale(1.025)`)
        el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
        el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`)
      })
    }
    const onLeave = () => {
      reset(current)
      current = null
    }
    document.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)
    return () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
      cancelAnimationFrame(raf)
      reset(current)
    }
  }, [enabled])
}

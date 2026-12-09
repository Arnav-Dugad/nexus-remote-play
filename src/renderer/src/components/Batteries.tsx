import { useEffect, useRef, useState } from 'react'
import type { PadBattery } from '../../../shared/types'
import { nx } from '../lib/bridge'
import { useStore } from '../lib/store'
import { Glyph } from './Glyph'

const LEVEL = ['empty', 'low', 'medium', 'full'] as const

/** Live controller batteries (Windows XInput), updated whenever a level changes. */
export function useBatteries(): PadBattery[] {
  const [list, setList] = useState<PadBattery[]>([])
  useEffect(() => {
    void nx().controllers.batteries().then(setList)
    return nx().controllers.onBatteries(setList)
  }, [])
  return list
}

/** A controller with its battery, the way Xbox draws it: red when it is running low. */
function BatteryGlyph({ level }: { level: 0 | 1 | 2 | 3 }) {
  return <Glyph name={level <= 1 ? 'controller-battery-low' : 'controller-battery-full'} size={22} style={{ color: level <= 1 ? '#f0423c' : 'var(--text-2)' }} />
}

/** Top-bar indicator for wireless controllers; warns once per controller when a battery gets low. */
export function BatteryIndicator() {
  const list = useBatteries().filter((b) => !b.wired && b.level !== null)
  const { toast } = useStore()
  const warned = useRef(new Set<number>())
  useEffect(() => {
    for (const b of list) {
      if ((b.level ?? 3) <= 1 && !warned.current.has(b.slot)) {
        warned.current.add(b.slot)
        toast({ title: `Controller ${b.slot + 1} battery is low`, body: 'Charge it or swap the batteries soon.', tone: 'warn', key: `battery-${b.slot}` })
      } else if ((b.level ?? 0) >= 2) warned.current.delete(b.slot)
    }
  }, [list, toast])
  if (!list.length) return null
  return (
    <div className="batteries" role="status">
      {list.map((b) => (
        <span key={b.slot} title={`Controller ${b.slot + 1}: battery ${LEVEL[b.level ?? 0]}`} aria-label={`Controller ${b.slot + 1} battery ${LEVEL[b.level ?? 0]}`}>
          {list.length > 1 && <small>{b.slot + 1}</small>}
          <BatteryGlyph level={b.level ?? 0} />
        </span>
      ))}
    </div>
  )
}

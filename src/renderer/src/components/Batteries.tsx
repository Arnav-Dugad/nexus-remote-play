import { useEffect, useRef, useState } from 'react'
import type { PadBattery } from '../../../shared/types'
import { nx } from '../lib/bridge'
import { useStore } from '../lib/store'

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

function BatteryGlyph({ level }: { level: 0 | 1 | 2 | 3 }) {
  const color = level <= 1 ? '#f0423c' : '#fff'
  return (
    <svg width="22" height="12" viewBox="0 0 22 12" aria-hidden>
      <rect x="0.75" y="0.75" width="18" height="10.5" rx="2.5" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="1.5" />
      <rect x="19.5" y="3.5" width="2" height="5" rx="1" fill="rgba(255,255,255,0.6)" />
      {[0, 1, 2].map((i) => (
        <rect key={i} x={2.75 + i * 5.2} y="2.75" width="4.4" height="6.5" rx="1" fill={i < Math.max(1, level) ? color : 'transparent'} />
      ))}
    </svg>
  )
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

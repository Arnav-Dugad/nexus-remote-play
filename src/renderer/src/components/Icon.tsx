import type { CSSProperties } from 'react'
import { Glyph, type GlyphName } from './Glyph'

/** NEXUS icon set: original 24px stroke glyphs drawn for this app. */
const PATHS: Record<string, string> = {
  home: 'M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z',
  console: 'M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM12 7.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM9 17h6',
  play: 'M8 5.5v13a.6.6 0 0 0 .9.5l10.4-6.5a.6.6 0 0 0 0-1L8.9 5a.6.6 0 0 0-.9.5z',
  pulse: 'M3 12h4l2.5-6 5 12L17 12h4',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  gamepad: 'M7.5 8h9a4.5 4.5 0 0 1 4.4 5.4l-.8 3.9a2 2 0 0 1-3.4 1L14.5 16h-5l-2.2 2.3a2 2 0 0 1-3.4-1l-.8-3.9A4.5 4.5 0 0 1 7.5 8zM8 11v3M6.5 12.5h3M15.5 11.5h.01M17.5 13.5h.01',
  settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-1.7 1l-.3 2h-4l-.3-2a7 7 0 0 1-1.7-1l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-3L3.2 9.3l2-3.4 1.9.7a7 7 0 0 1 1.7-1l.3-2h4l.3 2a7 7 0 0 1 1.7 1l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 3z',
  power: 'M12 3v8M7.1 6.4a7 7 0 1 0 9.8 0',
  refresh: 'M20 11a8 8 0 0 0-14.7-4.3L4 8.5M4 4v4.5h4.5M4 13a8 8 0 0 0 14.7 4.3l1.3-1.8M20 20v-4.5h-4.5',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5v1.5A3.5 3.5 0 0 0 8.5 11M16 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 13v4M8.5 20h7M10 17h4v3h-4z',
  dpad: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  grid: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
  star: 'M12 3.8l2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z',
  pip: 'M3 5h18v14H3zM12.5 11.5h6v5h-6z',
  fullscreen: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  exitFullscreen: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  volume: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11',
  mute: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16 9.5l5 5M21 9.5l-5 5',
  mic: 'M12 3.5a2.5 2.5 0 0 1 2.5 2.5v5.5a2.5 2.5 0 0 1-5 0V6A2.5 2.5 0 0 1 12 3.5zM6.5 11a5.5 5.5 0 0 0 11 0M12 16.5V20',
  micOff: 'M9.5 9.5v2a2.5 2.5 0 0 0 4.3 1.7M14.5 9V6a2.5 2.5 0 0 0-4.9-.7M6.5 11a5.5 5.5 0 0 0 9.2 4M17.5 11a5.5 5.5 0 0 1-.4 2M12 16.5V20M4 4l16 16',
  chart: 'M4 20h16M7 16v-4M11 16V8M15 16v-6M19 16V5',
  camera: 'M4 8.5a1.5 1.5 0 0 1 1.5-1.5h2.2L9 5h6l1.3 2h2.2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  alert: 'M12 4 2.8 19.5h18.4zM12 10v4M12 17h.01',
  info: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11v5M12 8h.01',
  wifi: 'M2.5 9a14 14 0 0 1 19 0M5.5 12.3a9.5 9.5 0 0 1 13 0M8.6 15.5a5 5 0 0 1 6.8 0M12 19h.01',
  ethernet: 'M5 5h14v9H5zM8 14v4M12 14v4M16 14v4M8 8.5v2M11 8.5v2M13 8.5v2M16 8.5v2',
  download: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14',
  upload: 'M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19.5h14',
  chevronRight: 'M9.5 6l6 6-6 6',
  chevronDown: 'M6 9.5l6 6 6-6',
  logout: 'M15 4h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-3M10 8l-4 4 4 4M6 12h9',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 15.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z',
  layers: 'M12 4 3 8.5 12 13l9-4.5zM3 12.5l9 4.5 9-4.5M3 16.5l9 4.5 9-4.5',
  globe: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5M12 3.5C9.5 6 8.5 9 8.5 12s1 6 3.5 8.5',
  cpu: 'M7 7h10v10H7zM10 10h4v4h-4zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  monitor: 'M3.5 5h17v11h-17zM9 20h6M12 16v4',
  plus: 'M12 5v14M5 12h14',
  copy: 'M8 8h11v12H8zM5 16V4h11',
  trash: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20a7.5 7.5 0 0 1 15 0',
  shield: 'M12 3.5 5 6v5.5c0 4.3 2.9 7.8 7 9 4.1-1.2 7-4.7 7-9V6z',
  route: 'M6 18.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 9.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 16.5h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7',
  disconnect: 'M9 7.5 7.5 6A4 4 0 0 0 2 11.5l1.5 1.5M15 16.5l1.5 1.5a4 4 0 0 0 5.5-5.5L20.5 11M8 16l2-2M14 10l2-2M4 4l16 16',
  bolt: 'M13 3 5 13.5h6L10 21l8-10.5h-6z',
  compare: 'M12 3v18M4 6h5v12H4zM15 6h5v12h-5',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
  keyboard: 'M3 6.5h18v11H3zM6.5 10h.01M9.5 10h.01M12.5 10h.01M15.5 10h.01M17.5 10h.01M8 14h8',
  speaker: 'M7 3.5h10v17H7zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM12 7h.01',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  file: 'M6 3.5h8l4 4v13H6zM14 3.5v4h4M9 13h6M9 16.5h6',
  message: 'M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9.5a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 5 4.5zM8 9h8M8 12.5h5',
  more: 'M4.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0zM10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0zM16.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0z',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L12 6.3M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1'
}

export type IconName = keyof typeof PATHS

// Where the bundled Fluent UI set has the real thing, it is used instead of the line drawing.
const FLUENT: Partial<Record<IconName, GlyphName>> = {
  trophy: 'trophy-regular',
  star: 'star-filled',
  gamepad: 'xbox-controller-regular',
  console: 'xbox-console-regular',
  message: 'game-chat-regular',
  grid: 'games-regular'
}

export function Icon({ name, size = 18, stroke = 1.75, style, className, label }: { name: IconName; size?: number; stroke?: number; style?: CSSProperties; className?: string; label?: string }) {
  const fluent = FLUENT[name]
  if (fluent) return <Glyph name={fluent} size={size} style={style} className={className} label={label} />
  const filled = name === 'play'
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      style={style}
      className={className}
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

/** NEXUS mark: an abstract four-way junction (four arms meeting at a core). Original artwork. */
export function NexusMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect x="1" y="1" width="30" height="30" rx="8" fill="#0f1a14" stroke="#2fb872" strokeOpacity="0.45" />
      <path d="M9 9l5.2 5.2M23 9l-5.2 5.2M9 23l5.2-5.2M23 23l-5.2-5.2" stroke="#2fb872" strokeWidth="2.6" strokeLinecap="round" />
      <rect x="13" y="13" width="6" height="6" rx="1.6" fill="#f2f5f3" />
    </svg>
  )
}

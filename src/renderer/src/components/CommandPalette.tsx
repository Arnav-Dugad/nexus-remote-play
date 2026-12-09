import { useEffect, useMemo, useRef, useState } from 'react'
import { useFriends, useRecentTitles } from '../lib/xbl'
import { focusFriend, showMessages } from '../lib/friends'
import { openReportProblem } from './ReportProblem'
import { nx } from '../lib/bridge'
import { playGame } from '../lib/play'
import { primaryConsole, useStore } from '../lib/store'
import { Icon, type IconName } from './Icon'
import { fuzzyScore } from '../lib/text'

interface Action {
  id: string
  group: string
  title: string
  hint?: string
  icon: IconName
  keywords?: string
  run: () => void
}

/** Ctrl+K: search and run any action in the app. */
export function CommandPalette() {
  const s = useStore()
  const { paletteOpen, setPaletteOpen } = s
  const [query, setQuery] = useState('')
  const [sel, setSel] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  // Recent games join the search (cached answer first, refreshed when the palette opens).
  const games = useRecentTitles(paletteOpen && s.account.signedIn).data ?? []
  const friends = useFriends(paletteOpen && s.account.signedIn).data ?? []

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK' && s.route !== 'stream') {
        e.preventDefault()
        setPaletteOpen(!paletteOpen)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [paletteOpen, setPaletteOpen, s.route])

  useEffect(() => {
    if (paletteOpen) {
      setQuery('')
      setSel(0)
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [paletteOpen])

  const actions = useMemo<Action[]>(() => {
    const close = (fn: () => void) => () => {
      setPaletteOpen(false)
      fn()
    }
    const a: Action[] = []
    const primary = primaryConsole(s.consoles, s.settings)
    for (const c of s.consoles) {
      if (c.remotePlayEnabled && c.powerState !== 'Off') a.push({ id: `play:${c.serverId}`, group: 'Play', title: `Play on ${c.name}`, icon: 'play', keywords: 'stream start remote', run: close(() => s.startStream(c)) })
      if (c.powerState !== 'On' && c.wakeSupported)
        a.push({
          id: `wake:${c.serverId}`,
          group: 'Play',
          title: `Wake ${c.name}`,
          icon: 'power',
          keywords: 'turn on power',
          run: close(() => void nx().consoles.power(c.serverId, 'WakeUp').then((r) => s.toast(r.ok ? { title: 'Waking your console', tone: 'ok' } : { title: 'Could not wake', body: r.error.message, tone: 'danger' })))
        })
    }
    for (const g of games.slice(0, 20))
      a.push({ id: `game:${g.titleId}`, group: 'Games', title: `Play ${g.name}`, icon: 'grid', keywords: 'game launch open title', hint: g.productId && primary?.powerState === 'On' ? 'Opens on console' : undefined, run: close(() => void playGame(s, primary, g)) })
    // Friends: online ones first (Xbox Live's order), each opens on the Friends page.
    for (const f of friends.slice(0, 40))
      a.push({
        id: `friend:${f.xuid}`,
        group: 'Friends',
        title: f.gamertag,
        icon: 'user',
        keywords: `friend gamertag ${f.playing ?? ''} ${f.online ? 'online' : ''}`,
        hint: f.playing ?? (f.online ? 'Online' : undefined),
        run: close(() => {
          focusFriend(f.xuid)
          window.dispatchEvent(new CustomEvent('nx-friend-focus'))
          s.navigate('friends')
        })
      })
    const pages: [typeof s.route, string, IconName, string][] = [
      ['home', 'Home', 'home', 'start console play'],
      ['library', 'Games', 'grid', 'library installed games apps console storage'],
      ['friends', 'Friends', 'user', 'people online playing compare gamertag'],
      ['profile', 'Profile & stats', 'user', 'achievements gamerscore play time statistics me'],
      ['captures', 'Captures', 'camera', 'screenshots clips videos gallery'],
      ['settings', 'Settings', 'settings', 'preferences options']
    ]
    for (const [r, t, i, k] of pages) a.push({ id: `go:${r}`, group: 'Go to', title: t, icon: i, keywords: k, run: close(() => s.navigate(r)) })
    a.push({
      id: 'go:messages',
      group: 'Go to',
      title: 'Messages',
      icon: 'message',
      keywords: 'inbox chat xbox messages unread',
      run: close(() => {
        showMessages()
        s.navigate('friends')
      })
    })
    for (const [sec, t, k] of [
      ['controls', 'Controller, keyboard and mouse', 'buttons keys mapping vibration sensitivity'],
      ['general', 'Notifications and startup', 'friends windows phone second screen night mode'],
      ['help', 'Check my connection', 'network test latency nat relay away from home internet'],
      ['about', 'Updates, data and other PCs', 'version export import delete privacy images']
    ] as const)
      a.push({ id: `set:${sec}`, group: 'Settings', title: t, icon: 'settings', keywords: k, run: close(() => s.navigate('settings', { section: sec })) })
    if (s.update.state === 'downloaded') a.push({ id: 'install', group: 'Actions', title: `Restart and install ${s.update.version ?? 'the update'}`, icon: 'download', keywords: 'update upgrade new version', run: close(() => void nx().updates.install()) })
    a.push({ id: 'shortcuts', group: 'Actions', title: 'Keyboard & controller shortcuts', icon: 'keyboard', keywords: 'keys hotkeys help ?', run: close(() => window.dispatchEvent(new Event('nx-shortcuts'))) })
    a.push({ id: 'refresh', group: 'Actions', title: 'Refresh consoles', icon: 'refresh', run: close(() => void s.refreshConsoles(true)) })
    a.push({ id: 'report-problem', group: 'Actions', title: 'Report a problem', icon: 'alert', keywords: 'bug issue help support feedback github', run: close(() => openReportProblem()) })
    a.push({ id: 'fullscreen', group: 'Actions', title: s.fullscreen ? 'Exit fullscreen' : 'Enter fullscreen', icon: 'fullscreen', run: close(() => void nx().app.setFullscreen(!s.fullscreen)) })
    return a
  }, [s, setPaletteOpen, games, friends])

  const results = useMemo(() => {
    // Friends join once you type, so they never crowd out pages and actions.
    if (!query.trim()) return actions.filter((a) => a.group !== 'Friends').slice(0, 40)
    return actions
      .map((a) => ({ a, score: Math.max(fuzzyScore(query, a.title), fuzzyScore(query, `${a.group} ${a.keywords ?? ''}`) - 200) }))
      .filter((r) => r.score >= 0)
      .sort((x, y) => y.score - x.score)
      .slice(0, 30)
      .map((r) => r.a)
  }, [actions, query])

  useEffect(() => setSel(0), [query])
  useEffect(() => {
    document.querySelector('.palette-item[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  if (!paletteOpen) return null

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSel((v) => Math.min(results.length - 1, v + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSel((v) => Math.max(0, v - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      results[sel]?.run()
    } else if (e.key === 'Escape') {
      setPaletteOpen(false)
    }
  }

  let lastGroup = ''
  return (
    <div className="palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setPaletteOpen(false)}>
      <div className="palette" role="dialog" aria-label="Command palette" onKeyDown={onKey}>
        <input ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search actions, consoles, settings…" aria-label="Search actions" role="combobox" aria-expanded="true" aria-controls="palette-list" />
        <div className="palette-list" id="palette-list" role="listbox">
          {results.length === 0 && <div className="palette-group">No results</div>}
          {results.map((r, i) => {
            const header = !query.trim() && r.group !== lastGroup ? r.group : null
            lastGroup = r.group
            return (
              <div key={r.id}>
                {header && <div className="palette-group">{header}</div>}
                <button className="palette-item" role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onFocus={() => setSel(i)} onClick={() => r.run()}>
                  <Icon name={r.icon} size={16} />
                  {r.title}
                  {r.hint && <span className="hint">{r.hint}</span>}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

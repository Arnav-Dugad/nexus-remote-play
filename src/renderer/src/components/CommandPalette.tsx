import { useEffect, useMemo, useRef, useState } from 'react'
import { allProfiles } from '../../../shared/profiles'
import type { TitleInfo } from '../../../shared/types'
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
      ['home', 'Home', 'home', 'start'],
      ['consoles', 'Consoles', 'console', 'xbox devices'],
      ['controls', 'Keyboard & mouse', 'keyboard', 'keys controls layout driving'],
      ['library', 'Library', 'grid', 'installed games apps console storage'],
      ['captures', 'Captures', 'camera', 'screenshots clips videos gallery'],
      ['profile', 'Profile & stats', 'user', 'achievements gamerscore play time statistics me'],
      ['friends', 'Friends', 'user', 'people online playing compare gamertag'],
      ['studio', 'Picture', 'sparkle', 'quality upscaling sharpening fsr'],
      ['network', 'Network', 'pulse', 'latency ping lab diagnostics'],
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
    for (const [sec, t] of [
      ['account', 'Account'],
      ['streaming', 'Streaming profiles'],
      ['graphics', 'Graphics and GPU'],
      ['controller', 'Controller and key mapping'],
      ['audio', 'Audio devices'],
      ['display', 'Display and overlay'],
      ['accessibility', 'Accessibility'],
      ['transfer', 'Move to another PC (export or import setup)'],
      ['privacy', 'Privacy and data'],
      ['updates', 'Updates'],
      ['about', 'About']
    ] as const)
      a.push({ id: `set:${sec}`, group: 'Settings', title: t, icon: 'settings', run: close(() => s.navigate('settings', { section: sec })) })
    for (const p of allProfiles(s.settings.customProfiles))
      a.push({
        id: `profile:${p.id}`,
        group: 'Streaming profile',
        title: `Use ${p.name}`,
        hint: s.settings.activeProfileId === p.id ? 'Active' : undefined,
        icon: 'bolt',
        keywords: p.description,
        run: close(() => void s.saveSettings((x) => ({ ...x, activeProfileId: p.id })).then(() => s.toast({ title: `${p.name} profile active`, tone: 'ok' })))
      })
    for (const lvl of ['off', 'minimal', 'detailed', 'engineering'] as const)
      a.push({ id: `ovl:${lvl}`, group: 'Overlay', title: `Statistics overlay: ${lvl}`, icon: 'chart', hint: s.settings.display.overlayLevel === lvl ? 'Current' : undefined, run: close(() => void s.saveSettings((x) => ({ ...x, display: { ...x.display, overlayLevel: lvl } }))) })
    for (const m of ['off', 'auto', 'on'] as const)
      a.push({
        id: `kbm:${m}`,
        group: 'Keyboard & mouse',
        title: `Keyboard & mouse: ${m === 'on' ? 'always on' : m}`,
        icon: 'keyboard',
        hint: s.settings.controller.kbmMode === m ? 'Current' : undefined,
        run: close(() => void s.saveSettings((x) => ({ ...x, controller: { ...x.controller, kbmMode: m } })))
      })
    if (s.update.state === 'downloaded') a.push({ id: 'install', group: 'Actions', title: `Restart and install ${s.update.version ?? 'the update'}`, icon: 'download', keywords: 'update upgrade new version', run: close(() => void nx().updates.install()) })
    a.push({ id: 'shortcuts', group: 'Actions', title: 'Keyboard & controller shortcuts', icon: 'keyboard', keywords: 'keys hotkeys help ?', run: close(() => window.dispatchEvent(new Event('nx-shortcuts'))) })
    const toggle = (id: string, title: string, on: boolean, keywords: string, set: (v: boolean) => void) =>
      a.push({ id, group: 'Quick settings', title: `${title}: turn ${on ? 'off' : 'on'}`, icon: 'sliders', hint: on ? 'On' : 'Off', keywords, run: close(() => set(!on)) })
    toggle('night', 'Night mode', s.settings.audio.nightMode, 'audio compressor quiet loud dialogue', (v) => void s.saveSettings((x) => ({ ...x, audio: { ...x.audio, nightMode: v } })))
    toggle('replay', 'Record that', s.settings.replayBuffer, 'replay buffer clip last seconds f6', (v) => void s.saveSettings((x) => ({ ...x, replayBuffer: v })))
    toggle('sounds', 'Navigation sounds', s.settings.uiSounds, 'controller clicks audio', (v) => void s.saveSettings((x) => ({ ...x, uiSounds: v })))
    toggle('gamenet', 'Game network mode', s.settings.gameNetworkMode, 'wifi streaming power performance priority', (v) => void s.saveSettings((x) => ({ ...x, gameNetworkMode: v })))
    toggle('background', 'Keep running in the background', s.settings.keepRunning, 'tray notification area close minimise', (v) => void s.saveSettings((x) => ({ ...x, keepRunning: v, startWithWindows: v ? x.startWithWindows : false })))
    toggle('accent', 'My Xbox colour as accent', s.settings.display.accent === 'profile', 'colour color theme profile accent', (v) => void s.saveSettings((x) => ({ ...x, display: { ...x.display, accent: v ? 'profile' : 'xbox' } })))
    a.push({
      id: 'friend-alerts',
      group: 'Quick settings',
      title: s.settings.friendAlerts === 'off' ? 'Friend notifications: turn on' : 'Friend notifications: turn off',
      icon: 'sliders',
      hint: s.settings.friendAlerts === 'off' ? 'Off' : s.settings.friendAlerts === 'all' ? 'All friends' : 'Favorites',
      keywords: 'friends online alerts windows notifications',
      run: close(() => void s.saveSettings((x) => ({ ...x, friendAlerts: x.friendAlerts === 'off' ? 'favorites' : 'off' })))
    })
    if (s.settings.uiScale !== 1) a.push({ id: 'zoom-reset', group: 'Quick settings', title: 'Reset interface size to 100%', icon: 'sliders', hint: `${Math.round(s.settings.uiScale * 100)}%`, keywords: 'zoom text size scale', run: close(() => void s.saveSettings((x) => ({ ...x, uiScale: 1 }))) })
    a.push({ id: 'refresh', group: 'Actions', title: 'Refresh consoles', icon: 'refresh', run: close(() => void s.refreshConsoles(true)) })
    a.push({ id: 'probe', group: 'Actions', title: 'Run network test', icon: 'pulse', run: close(() => (s.navigate('network'), void s.runProbe(false))) })
    a.push({ id: 'updates', group: 'Actions', title: 'Check for updates', icon: 'download', run: close(() => void nx().updates.check().then(() => s.navigate('settings', { section: 'updates' }))) })
    a.push({
      id: 'report',
      group: 'Actions',
      title: 'Export diagnostic report',
      icon: 'file',
      run: close(() => void nx().logs.exportReport({}).then((r) => r.ok && r.value && s.toast({ title: 'Report saved', body: r.value, tone: 'ok' })))
    })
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

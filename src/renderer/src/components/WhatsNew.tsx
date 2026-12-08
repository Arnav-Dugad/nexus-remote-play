import { Fragment, useEffect, useState, type ReactNode } from 'react'
import changelog from '../../../../CHANGELOG.md?raw'
import { nx } from '../lib/bridge'
import { useStore } from '../lib/store'
import { Modal } from './ui'
import { compareVersions, noteHighlights, notesSince, releaseNotes } from '../lib/text'

/** Minimal inline markdown: **bold** and `code`. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={i} style={{ color: 'var(--text-1)' }}>{part.slice(2, -2)}</strong>
    if (part.startsWith('`') && part.endsWith('`')) return <code key={i} className="mono">{part.slice(1, -1)}</code>
    return <Fragment key={i}>{part}</Fragment>
  })
}

export function NotesBody({ notes }: { notes: string }) {
  const blocks: ReactNode[] = []
  let list: string[] = []
  const flush = () => {
    if (list.length) {
      blocks.push(
        <ul key={blocks.length} style={{ margin: '0 0 6px', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {list.map((l, i) => (
            <li key={i}>{inline(l)}</li>
          ))}
        </ul>
      )
      list = []
    }
  }
  for (const line of notes.split('\n')) {
    if (line.startsWith('- ')) list.push(line.slice(2))
    else if (line.trim()) {
      flush()
      blocks.push(<p key={blocks.length}>{inline(line)}</p>)
    }
  }
  flush()
  return <>{blocks}</>
}

/** Shows the release notes once after the app was updated to a new version. */
export function WhatsNew() {
  const { settings, saveSettings, route } = useStore()
  const [version, setVersion] = useState<string | null>(null)
  const [full, setFull] = useState(false)
  useEffect(() => {
    void nx().app.info().then((i) => setVersion(i.version))
  }, [])
  const notes = version ? releaseNotes(changelog, version) : null
  // Fresh installs (onboarding not finished) and versions without notes just record the version.
  // Existing users updating from a build that predates this field still see the notes.
  // A downgrade (last seen is newer) has nothing new to announce either.
  const downgrade = !!version && !!settings.lastSeenVersion && compareVersions(settings.lastSeenVersion, version) > 0
  const firstRun = !!version && settings.lastSeenVersion !== version && (!settings.onboardingComplete || !notes || downgrade)
  useEffect(() => {
    // First install (or no notes for this version): nothing to announce, just remember the version.
    if (firstRun && version) void saveSettings((x) => ({ ...x, lastSeenVersion: version }))
  }, [firstRun, version, saveSettings])
  if (!version || firstRun || route === 'stream' || route === 'onboarding' || !settings.onboardingComplete) return null
  if (settings.lastSeenVersion === version || !notes) return null
  const dismiss = () => void saveSettings((x) => ({ ...x, lastSeenVersion: version }))
  const since = notesSince(changelog, version, settings.lastSeenVersion, 80)
  // After many updates, lead with one line of highlights per version; the full notes are a click away.
  const many = since.sections.length > 3
  return (
    <Modal
      title={many ? `${since.sections.length} updates since ${settings.lastSeenVersion}` : since.sections.length > 1 ? `What's new since ${settings.lastSeenVersion}` : `What's new in ${version}`}
      onClose={dismiss}
      actions={
        <button className="btn primary" onClick={dismiss} autoFocus>
          Got it
        </button>
      }
    >
      <div tabIndex={0} role="region" aria-label="Release notes" style={{ maxHeight: '52vh', overflowY: 'auto', fontSize: 14, lineHeight: 1.55, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {many && !full ? (
          <>
            <ul className="whatsnew-highlights">
              {since.sections.map((s) => (
                <li key={s.version}>
                  <b>{s.version.replace(/\.0$/, '')}</b>
                  <span>{noteHighlights(s.notes).join(' · ')}</span>
                </li>
              ))}
            </ul>
            <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setFull(true)}>
              Show the full notes
            </button>
          </>
        ) : since.sections.length > 1 ? (
          <>
            {since.sections.map((s) => (
              <section key={s.version} className="notes-version">
                <h3>Version {s.version}</h3>
                <NotesBody notes={s.notes} />
              </section>
            ))}
            {since.more > 0 && <p className="faint">…and {since.more} earlier update{since.more === 1 ? '' : 's'} (see the changelog on GitHub).</p>}
          </>
        ) : (
          <NotesBody notes={notes} />
        )}
      </div>
    </Modal>
  )
}

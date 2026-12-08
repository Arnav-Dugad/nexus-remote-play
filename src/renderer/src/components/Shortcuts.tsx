import { Modal } from './ui'
import { PadGlyph } from './ButtonHints'

const GROUPS: { title: string; rows: [string, string][] }[] = [
  {
    title: 'Everywhere',
    rows: [
      ['Ctrl K', 'Search actions, games and settings'],
      ['Ctrl +  /  Ctrl −', 'Interface size (Ctrl 0 resets)'],
      ['F11', 'Full screen'],
      ['?', 'This list']
    ]
  },
  {
    title: 'While streaming',
    rows: [
      ['F1', 'Keyboard & mouse keys'],
      ['F2', 'Statistics overlay'],
      ['F3', 'Mini player (small window on top)'],
      ['F6', 'Record that: save the last 30–60 s'],
      ['F7', 'Record a clip'],
      ['F8', 'Screenshot'],
      ['F9', 'Mute'],
      ['F10', 'Request a fresh frame'],
      ['Caps Lock', 'Switch keyboard layout'],
      ['Esc', 'Release the mouse'],
      ['Ctrl Alt Q', 'Disconnect']
    ]
  }
]

/** All keyboard and controller shortcuts in one sheet (press ?). */
export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal
      title="Shortcuts"
      onClose={onClose}
      actions={
        <button className="btn primary" onClick={onClose}>
          Done
        </button>
      }
    >
      <div className="shortcuts">
        {[GROUPS[0]].map((g) => (
          <section key={g.title}>
            <h4>{g.title}</h4>
            {g.rows.map(([k, what]) => (
              <div key={k} className="shortcut-row">
                <span>{what}</span>
                <span className="keys">
                  {k.split('  /  ').map((part, i) => (
                    <span key={i}>
                      {i > 0 && <span className="faint"> / </span>}
                      {part.split(' ').map((key) => (
                        <kbd key={key} className="kbd">
                          {key}
                        </kbd>
                      ))}
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </section>
        ))}
        <section>
          <h4>Controller</h4>
          <div className="shortcut-row">
            <span>Move, select, back, search</span>
            <span className="keys">
              D-pad <PadGlyph b="A" size={20} /> <PadGlyph b="B" size={20} /> <PadGlyph b="Y" size={20} />
            </span>
          </div>
          <div className="shortcut-row">
            <span>Switch tab</span>
            <span className="keys">
              <PadGlyph b="LB" size={20} /> <PadGlyph b="RB" size={20} />
            </span>
          </div>
          <div className="shortcut-row">
            <span>Stream menu (hold)</span>
            <span className="keys">
              <PadGlyph b="LB" size={20} /> + <PadGlyph b="RB" size={20} /> + View
            </span>
          </div>
          <div className="shortcut-row">
            <span>Xbox button (hold)</span>
            <span className="keys">View + Menu</span>
          </div>
        </section>
        {[GROUPS[1]].map((g) => (
          <section key={g.title}>
            <h4>{g.title}</h4>
            {g.rows.map(([k, what]) => (
              <div key={k} className="shortcut-row">
                <span>{what}</span>
                <span className="keys">
                  {k.split('  /  ').map((part, i) => (
                    <span key={i}>
                      {i > 0 && <span className="faint"> / </span>}
                      {part.split(' ').map((key) => (
                        <kbd key={key} className="kbd">
                          {key}
                        </kbd>
                      ))}
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </section>
        ))}
      </div>
    </Modal>
  )
}

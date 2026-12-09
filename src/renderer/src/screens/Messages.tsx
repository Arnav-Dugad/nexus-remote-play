import { useMemo, useState } from 'react'
import type { FriendInfo, MessageThread } from '../../../shared/types'
import { XboxButtonMark } from '../components/Artwork'
import { Icon } from '../components/Icon'
import { fmt } from '../components/ui'
import { nx } from '../lib/bridge'
import { useInbox } from '../lib/xbl'
import { artUrl } from '../lib/text'

export function MessagesView({ friends, onOpenFriend }: { friends: FriendInfo[] | null; onOpenFriend: (xuid: string) => void }) {
  const inbox = useInbox()
  // Newest first, unread marked; the inbox refreshes itself every minute.
  const shown = inbox.data?.threads ?? []
  const friendIds = useMemo(() => new Set((friends ?? []).map((f) => f.xuid)), [friends])

  return (
    <section className="messages" aria-label="Messages">
      <p className="msg-note muted">
        <Icon name="info" size={14} /> Read-only: reply on your Xbox, in the Xbox app on your phone, or on xbox.com. Messages stay on this PC only while the app is open.
      </p>

      {inbox.data === undefined && inbox.loading ? (
        <div className="msg-list">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton" style={{ height: 76, borderRadius: 14 }} />
          ))}
        </div>
      ) : inbox.error && !inbox.data ? (
        <div className="empty" style={{ padding: '40px 0' }}>
          <Icon name="alert" size={30} />
          <strong>Couldn't load your messages</strong>
          <span className="muted">Xbox Live didn't answer. The app tries again in a minute.</span>
        </div>
      ) : shown.length === 0 ? (
        <div className="empty" style={{ padding: '40px 0' }}>
          <Icon name="check" size={30} />
          <strong>No messages</strong>
          <span className="muted">Messages from friends and from Xbox show up here.</span>
        </div>
      ) : (
        <ul className="msg-list stagger">
          {shown.map((t, i) => (
            <MessageRow key={t.id} t={t} i={i} friendIds={friendIds} onOpenFriend={onOpenFriend} />
          ))}
        </ul>
      )}
    </section>
  )
}

function threadTitle(t: MessageThread): string {
  if (t.system) return 'Xbox'
  if (!t.people.length) return 'Just you'
  if (t.people.length <= 3) return t.people.map((p) => p.gamertag).join(', ')
  return `${t.people.slice(0, 2).map((p) => p.gamertag).join(', ')} and ${t.people.length - 2} others`
}

function MessageRow({ t, i, friendIds, onOpenFriend }: { t: MessageThread; i: number; friendIds: Set<string>; onOpenFriend: (xuid: string) => void }) {
  const title = threadTitle(t)
  const who = t.from === 'you' ? 'You' : t.group && t.from !== 'xbox' ? t.from : null
  const body = t.text || (t.link ? '' : 'Sent something that only shows on Xbox (an image, clip or invite).')
  const person = !t.group && t.people[0]
  const isFriend = person && friendIds.has(person.xuid)
  const [picFailed, setPicFailed] = useState(false)
  return (
    <li className={`msg-row ${t.unread ? 'unread' : ''}`} style={{ ['--i' as string]: Math.min(i, 10) }}>
      <span className={`msg-pic ${t.system ? 'xbox' : ''}`} aria-hidden>
        {t.system ? <XboxButtonMark size={22} /> : person && person.picture && !picFailed ? <img src={artUrl(person.picture, 96)} alt="" loading="lazy" onError={() => setPicFailed(true)} /> : t.group ? <Icon name="user" size={18} /> : title.slice(0, 1).toUpperCase()}
      </span>
      <div className="msg-main">
        <div className="msg-head">
          <strong className="msg-title">{title}</strong>
          {t.unread && <span className="msg-new">New</span>}
          <span className="msg-when muted">{t.at ? fmt.ago(t.at) : ''}</span>
        </div>
        {body && (
          <p className="msg-text">
            {who && <span className="msg-who">{who}: </span>}
            {body}
          </p>
        )}
        {(t.link || isFriend) && (
          <div className="msg-actions">
            {t.link && (
              <button className="btn sm" onClick={() => void nx().app.openExternal(t.link!.url)}>
                <Icon name="external" size={13} /> {t.link.label}
              </button>
            )}
            {isFriend && (
              <button className="btn sm ghost" onClick={() => onOpenFriend(person.xuid)}>
                <Icon name="compare" size={13} /> Compare games
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  )
}

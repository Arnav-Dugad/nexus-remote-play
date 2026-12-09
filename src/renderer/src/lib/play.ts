import type { ConsoleInfo, TitleInfo } from '../../../shared/types'
import { nx } from './bridge'
import type { useStore } from './store'

type Store = ReturnType<typeof useStore>

/**
 * Plays a game: asks a console that is on to open it (when it has a Store ID), then starts
 * Remote Play. Consoles that are off or have Remote Play disabled send the user Home with what to do.
 */
export async function playGame(s: Store, primary: ConsoleInfo | null, g: TitleInfo): Promise<void> {
  if (!primary || !primary.remotePlayEnabled || primary.powerState === 'Off') {
    // Home shows the console and what to do about it.
    s.navigate('home')
    return s.toast({ title: primary ? `${primary.name} can't stream right now` : 'No console found', body: primary && !primary.remotePlayEnabled ? 'Turn on Remote features on the Xbox: Settings › Devices & connections › Remote features.' : 'Turn the console on, or wake it from Home.', tone: 'warn' })
  }
  const launched = g.productId && primary.powerState === 'On' ? (await nx().consoles.launch(primary.serverId, g.productId)).ok : false
  s.toast(
    launched
      ? { title: `Opening ${g.name}`, body: `${primary.name} is starting the game while the stream connects.`, tone: 'ok' }
      : { title: 'Starting Remote Play', body: `Open ${g.name} from your console once the stream starts.`, tone: 'info' }
  )
  s.startStream(primary, g)
}

import type { ConsoleInfo, TitleInfo } from '../../../shared/types'
import { nx } from './bridge'
import type { useStore } from './store'

type Store = ReturnType<typeof useStore>

/**
 * Plays a game: asks a console that is on to open it (when it has a Store ID), then starts
 * Remote Play. Consoles that are off or have Remote Play disabled send the user to Consoles.
 */
export async function playGame(s: Store, primary: ConsoleInfo | null, g: TitleInfo): Promise<void> {
  if (!primary || !primary.remotePlayEnabled || primary.powerState === 'Off') return s.navigate('consoles')
  const launched = g.productId && primary.powerState === 'On' ? (await nx().consoles.launch(primary.serverId, g.productId)).ok : false
  s.toast(
    launched
      ? { title: `Opening ${g.name}`, body: `${primary.name} is starting the game while the stream connects.`, tone: 'ok' }
      : { title: 'Starting Remote Play', body: `Open ${g.name} from your console once the stream starts.`, tone: 'info' }
  )
  s.startStream(primary, g)
}

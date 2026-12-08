import type { ConsoleInfo, NetworkProbeResult, XboxStatusInfo } from '../../../shared/types'

export interface Check {
  id: string
  label: string
  state: 'ok' | 'warn' | 'fail' | 'pending'
  /** What it found, or how to fix it. */
  detail: string
}

const SERIES = /series/i

/**
 * Everything Remote Play needs, checked from what the app already knows: sign-in, Xbox Live's own
 * status, consoles on the account, remote features and wake on each, and this PC's network.
 */
export function setupChecks(input: {
  signedIn: boolean
  consoles: ConsoleInfo[]
  consolesLoading: boolean
  status?: XboxStatusInfo
  streamingIssues: string[]
  probe: NetworkProbeResult | null
}): Check[] {
  const out: Check[] = []
  out.push(input.signedIn ? { id: 'signin', label: 'Signed in to Xbox', state: 'ok', detail: 'Your Microsoft account is signed in.' } : { id: 'signin', label: 'Signed in to Xbox', state: 'fail', detail: 'Sign in with the Microsoft account that is on your console.' })
  if (!input.signedIn) return out
  out.push(
    !input.status
      ? { id: 'xbl', label: 'Xbox Live', state: 'pending', detail: 'Checking Xbox Live status…' }
      : input.streamingIssues.length
        ? { id: 'xbl', label: 'Xbox Live', state: 'warn', detail: `Microsoft reports problems with ${input.streamingIssues.join(' and ')}. Streaming may fail until it is fixed.` }
        : { id: 'xbl', label: 'Xbox Live', state: 'ok', detail: 'All Xbox Live services are running.' }
  )
  if (input.consolesLoading && !input.consoles.length) out.push({ id: 'consoles', label: 'Consoles on your account', state: 'pending', detail: 'Looking for your consoles…' })
  else if (!input.consoles.length) out.push({ id: 'consoles', label: 'Consoles on your account', state: 'fail', detail: 'No console found. On the Xbox, sign in with this account and turn on Settings › Devices & connections › Remote features.' })
  else out.push({ id: 'consoles', label: 'Consoles on your account', state: 'ok', detail: `${input.consoles.length} console${input.consoles.length === 1 ? '' : 's'} found.` })
  // With one console ready, another one's settings are only a note (it may be off on purpose).
  const anyReady = input.consoles.some((c) => c.remotePlayEnabled && c.powerState !== 'Off')
  for (const c of input.consoles) {
    const name = c.name || (SERIES.test(c.consoleType) ? 'Xbox Series' : 'Xbox One')
    if (!c.remotePlayEnabled)
      out.push({ id: `remote:${c.serverId}`, label: `${name}: Remote Play`, state: anyReady ? 'warn' : 'fail', detail: `Remote features are off${anyReady ? ' (only matters if you want to stream from this console)' : ''}. On this Xbox: Settings › Devices & connections › Remote features › Enable remote features.` })
    else if (c.powerState === 'Off' || !c.wakeSupported)
      out.push({ id: `wake:${c.serverId}`, label: `${name}: wake from anywhere`, state: 'warn', detail: 'This console can’t be woken remotely. On the Xbox, set Settings › General › Power options to Sleep.' })
    else out.push({ id: `ready:${c.serverId}`, label: `${name}: ready`, state: 'ok', detail: c.powerState === 'On' ? 'On, with Remote Play enabled.' : 'Asleep; it wakes when you press Play.' })
  }
  const p = input.probe
  if (!p) out.push({ id: 'net', label: 'This PC’s network', state: 'pending', detail: 'Testing the connection…' })
  else if (p.tcpRttMedianMs === null) out.push({ id: 'net', label: 'This PC’s network', state: 'fail', detail: 'Xbox streaming servers couldn’t be reached. Check the internet connection, VPN or firewall.' })
  else if (p.connectionType === 'wifi' && /2\.4/.test(p.wifi?.band ?? '')) out.push({ id: 'net', label: 'This PC’s network', state: 'warn', detail: 'On 2.4 GHz Wi-Fi. Use 5 GHz or Ethernet for a sharper, steadier picture.' })
  else out.push({ id: 'net', label: 'This PC’s network', state: 'ok', detail: p.connectionType === 'ethernet' ? 'Ethernet, the best choice for streaming.' : p.connectionType === 'wifi' ? `Wi-Fi${p.wifi?.band ? ` (${p.wifi.band})` : ''}. Ethernet is steadier for long sessions.` : 'Xbox streaming servers are reachable.' })
  return out
}

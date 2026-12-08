import type { NetworkProbeResult } from '../../../shared/types'

/**
 * A stable, private key for the network this PC is on: 'ethernet', or 'wifi:' plus the first 16 hex
 * characters of the SHA-256 of the Wi-Fi name. The name itself is never stored.
 */
export async function networkKey(probe: Pick<NetworkProbeResult, 'connectionType' | 'wifi'> | null): Promise<string | null> {
  if (!probe) return null
  if (probe.connectionType === 'ethernet') return 'ethernet'
  const ssid = probe.wifi?.ssid
  if (probe.connectionType !== 'wifi' || !ssid) return null
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`nexus-net:${ssid}`))
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `wifi:${hex.slice(0, 16)}`
}

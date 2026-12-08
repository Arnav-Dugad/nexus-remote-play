import type { IpcResult, NexusApi } from '../../../shared/ipc'
import { TransportError, type SignalingTransport } from '../../../engine/streamSession'

declare global {
  interface Window {
    nexus: NexusApi
  }
}

export const nx = (): NexusApi => window.nexus

/** Unwraps an IpcResult, throwing a TransportError that carries the user-facing message. */
export async function unwrap<T>(p: Promise<IpcResult<T>>): Promise<T> {
  const r = await p
  if (r.ok) return r.value
  throw new TransportError(r.error.code, r.error.message, r.error.status)
}

/** SignalingTransport implemented over Electron IPC (REST calls run in the main process). */
export const ipcTransport: SignalingTransport = {
  start: (o) => unwrap(nx().session.start(o)),
  waitProvisioned: (id) => unwrap(nx().session.waitProvisioned(id)),
  exchangeSdp: (id, sdp) => unwrap(nx().session.exchangeSdp(id, sdp)),
  exchangeIce: (id, c) => unwrap(nx().session.exchangeIce(id, c)),
  keepalive: (id) => unwrap(nx().session.keepalive(id)),
  stop: (id) => unwrap(nx().session.stop(id))
}

export const uiLog = (scope: string) => ({
  info: (m: string) => nx().logs.write('info', scope, m),
  warn: (m: string) => nx().logs.write('warn', scope, m),
  error: (m: string) => nx().logs.write('error', scope, m)
})

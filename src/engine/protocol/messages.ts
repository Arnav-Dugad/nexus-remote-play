/**
 * JSON envelopes used on the "message" data channel (messageV1) and "control" channel (controlV1).
 */

export interface ChannelMessage {
  type: 'Handshake' | 'HandshakeAck' | 'Message' | 'TransactionStart' | 'TransactionComplete' | 'ReceiverCancel' | string
  id?: string
  target?: string
  content?: string
  cv?: string
  version?: string
}

const uuid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
      })

export const handshake = (): string => JSON.stringify({ type: 'Handshake', version: 'messageV1', id: uuid(), cv: '0' })

export const message = (target: string, data: unknown): string =>
  JSON.stringify({ type: 'Message', content: JSON.stringify(data), id: uuid(), target, cv: '' })

export const transactionComplete = (id: string, data: unknown): string =>
  JSON.stringify({ type: 'TransactionComplete', content: JSON.stringify(data), id, cv: '' })

/** Messages sent after the handshake is acknowledged, describing this client to the console. */
export function clientConfiguration(width: number, height: number, installId: string): string[] {
  return [
    // An empty systemUis list lets the console render its own dialogs (keyboard, message boxes) in-stream.
    message('/streaming/systemUi/configuration', { version: [0, 2, 0], systemUis: [] }),
    message('/streaming/properties/clientappinstallidchanged', { clientAppInstallId: installId }),
    message('/streaming/characteristics/orientationchanged', { orientation: 0 }),
    message('/streaming/characteristics/touchinputenabledchanged', { touchInputEnabled: false }),
    message('/streaming/characteristics/clientdevicecapabilities', {}),
    message('/streaming/characteristics/dimensionschanged', {
      horizontal: width,
      vertical: height,
      preferredWidth: width,
      preferredHeight: height,
      safeAreaLeft: 0,
      safeAreaTop: 0,
      safeAreaRight: width,
      safeAreaBottom: height,
      supportsCustomResolution: true
    })
  ]
}

export const control = {
  authorization: () => JSON.stringify({ message: 'authorizationRequest', accessKey: '4BDB3609-C1F1-4195-9B37-FEFF45DA8B8E' }),
  gamepad: (gamepadIndex: number, wasAdded: boolean) => JSON.stringify({ message: 'gamepadChanged', gamepadIndex, wasAdded }),
  keyframe: () => JSON.stringify({ message: 'videoKeyframeRequested', ifrRequested: true })
}

export function parseChannelMessage(data: unknown): ChannelMessage | null {
  try {
    const text = typeof data === 'string' ? data : new TextDecoder().decode(data as ArrayBuffer)
    const m = JSON.parse(text) as ChannelMessage
    return m && typeof m === 'object' && typeof m.type === 'string' ? m : null
  } catch {
    return null
  }
}

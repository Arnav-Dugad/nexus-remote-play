import { logger } from './log'

const log = logger('http')

export class HttpError extends Error {
  constructor(
    public status: number,
    public url: string,
    public body: string
  ) {
    super(`HTTP ${status} from ${new URL(url).host}${new URL(url).pathname}`)
    this.name = 'HttpError'
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE' | 'PUT'
  headers?: Record<string, string>
  body?: string
  timeoutMs?: number
  /** Status codes treated as success in addition to 2xx. */
  accept?: number[]
}

export interface HttpResponse<T = unknown> {
  status: number
  headers: Headers
  text: string
  json: T
}

/**
 * Thin wrapper over the platform fetch (Node's undici inside Electron's main process).
 * TLS certificates are validated by default and NEXUS never disables validation.
 */
export async function request<T = unknown>(url: string, opts: RequestOptions = {}): Promise<HttpResponse<T>> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 15000)
  const started = Date.now()
  try {
    const res = await fetch(url, {
      method: opts.method ?? 'GET',
      headers: opts.headers,
      body: opts.body,
      signal: controller.signal,
      redirect: 'follow'
    })
    const text = await res.text()
    const ok = (res.status >= 200 && res.status < 300) || (opts.accept ?? []).includes(res.status)
    log.debug(`${opts.method ?? 'GET'} ${new URL(url).host}${new URL(url).pathname} -> ${res.status} (${Date.now() - started} ms)`)
    if (!ok) throw new HttpError(res.status, url, text.slice(0, 2000))
    let json: unknown = undefined
    if (text) {
      try {
        json = JSON.parse(text)
      } catch {
        json = undefined
      }
    }
    return { status: res.status, headers: res.headers, text, json: json as T }
  } catch (e) {
    if (e instanceof HttpError) throw e
    if ((e as Error).name === 'AbortError') throw new NetworkError(`Request to ${new URL(url).host} timed out`)
    throw new NetworkError(`Could not reach ${new URL(url).host}: ${(e as Error).message}`)
  } finally {
    clearTimeout(timer)
  }
}

export class NetworkError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NetworkError'
  }
}

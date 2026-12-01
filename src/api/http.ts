import { t } from '~/i18n'

export interface Resp<T> {
  code: number
  message: string
  data: T
  /** What the message replaces, for logs and debugging: the browser's own error (code 0), a proxy's reason phrase. */
  cause?: unknown
}

interface HttpOptions {
  apiBase: string
  getToken: () => string
  onUnauthorized: () => void
}

export interface RequestOptions {
  query?: Record<string, string | number | boolean | undefined>
  body?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
  skipAuthRedirect?: boolean
  anonymous?: boolean
}

const UNAUTHORIZED_COOLDOWN_MS = 1000

let opts: HttpOptions = { apiBase: '', getToken: () => '', onUnauthorized: () => {} }
let lastUnauthorized = -Infinity

export function configureHttp(o: HttpOptions): void {
  opts = o
  lastUnauthorized = -Infinity
}

/** A new sign-in: its first 401 must reach onUnauthorized even right after the previous token's. */
export function resetUnauthorizedCooldown(): void {
  lastUnauthorized = -Infinity
}

function fail<T>(code: number, message: string): Resp<T> {
  return { code, message, data: null as T }
}

// Aborts (including ones with a custom reason) are -1; everything else is a network failure: code 0 with a message in
// the UI's language (the browser's "Failed to fetch" differs per browser and is English), the error itself kept as cause.
function failFrom<T>(e: unknown, signal?: AbortSignal): Resp<T> {
  if (signal?.aborted || (e instanceof DOMException && e.name === 'AbortError')) return fail(-1, 'aborted')
  return { ...fail<T>(0, t('common.network_error')), cause: e }
}

function buildUrl(path: string, query: RequestOptions['query']): string {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined) params.set(k, String(v))
  const qs = params.toString()
  return `${opts.apiBase}/api${path}${qs ? `?${qs}` : ''}`
}

function isRawBody(b: unknown): b is BodyInit {
  return typeof b === 'string' || b instanceof FormData || b instanceof Blob || b instanceof ArrayBuffer || b instanceof URLSearchParams
}

export async function request<T>(method: 'GET' | 'POST' | 'PUT', path: string, o: RequestOptions = {}): Promise<Resp<T>> {
  const headers: Record<string, string> = { ...o.headers }
  if (!o.anonymous) {
    const token = opts.getToken()
    if (token && headers.Authorization === undefined) headers.Authorization = token // a caller may ask as someone else
  }
  let body: BodyInit | undefined
  if (o.body !== undefined) {
    if (isRawBody(o.body)) body = o.body
    else {
      body = JSON.stringify(o.body)
      headers['Content-Type'] = 'application/json'
    }
  }

  let res: Response
  try {
    res = await fetch(buildUrl(path, o.query), { method, headers, body, signal: o.signal })
  } catch (e) {
    return failFrom(e, o.signal)
  }

  let text: string
  try {
    text = await res.text()
  } catch (e) {
    return failFrom(e, o.signal)
  }

  let resp: Resp<T>
  try {
    const json: unknown = JSON.parse(text)
    if (!json || typeof json !== 'object' || Array.isArray(json) || typeof (json as { code?: unknown }).code !== 'number') {
      throw new Error('not an envelope')
    }
    const env = json as { code: number; message?: unknown; data?: unknown }
    resp = { code: env.code, message: typeof env.message === 'string' ? env.message : '', data: env.data as T }
  } catch {
    if (res.status >= 200 && res.status < 300) {
      return { ...fail<T>(502, t('common.bad_reply')), cause: res.statusText }
    }
    // Not the backend's envelope (a proxy's error page; no reason phrase at all over HTTP/2): say it in the UI's language.
    return { ...fail<T>(res.status, t('common.http_error', { status: res.status })), cause: res.statusText }
  }

  if (resp.code === 401 && !o.skipAuthRedirect && !o.anonymous) {
    const now = Date.now()
    if (now - lastUnauthorized >= UNAUTHORIZED_COOLDOWN_MS) {
      lastUnauthorized = now
      opts.onUnauthorized()
    }
  }
  return resp
}

export const get = <T>(path: string, o?: Omit<RequestOptions, 'body'>) => request<T>('GET', path, o)
export const post = <T>(path: string, body?: unknown, o?: Omit<RequestOptions, 'body'>) => request<T>('POST', path, { ...o, body })

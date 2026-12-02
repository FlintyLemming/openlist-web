import { appConfig } from '~/config'
import { t, type DictKey } from '~/i18n'
import { token } from '~/state/session'
import type { Resp } from './http'

export interface UploadHooks {
  /** `percent` is 0–100 and never goes backwards; `bytesPerSec` is smoothed. */
  onProgress(percent: number, bytesPerSec: number): void
  /** `backending`: every byte is on the server, which is still writing to the storage. */
  onStatus(s: 'uploading' | 'backending'): void
  signal: AbortSignal
}

export interface UploadOpts {
  overwrite: boolean
  asTask: boolean
  /** Password of the destination folder, '' for none. */
  password: string
}

/** The request got no answer at all (connection lost, offline, blocked). */
export class NetworkError extends Error {
  override name = 'NetworkError'
}

export interface UploadI18nError {
  key: DictKey
  params?: Record<string, string | number>
}

/** Client-generated upload error carrying an i18n key so UI can re-localize on locale change. */
export class UploadError extends Error {
  override name = 'UploadError'
  constructor(
    readonly key: DictKey,
    readonly params?: Record<string, string | number>,
  ) {
    super(t(key, params))
  }
}

const ALPHA = 0.3
const WINDOW_MS = 1000

/**
 * Progress from the high-water mark of the bytes sent so far (a resent chunk drops bytes, the bar must not go back) and
 * speed measured over 1-second windows, exponentially smoothed. A window with nothing sent reads 0 (a stall shows as
 * one) and the next one starts afresh. `start` is what was on the server before (a resume).
 */
export function createMeter(total: number, start = 0, now: () => number = Date.now): (sent: number) => [percent: number, bytesPerSec: number] {
  let peak = start
  let speed = 0
  let t0 = now()
  let b0 = start
  return (sent) => {
    peak = Math.max(peak, Math.min(sent, total))
    const t = now()
    if (t - t0 >= WINDOW_MS) {
      const inst = ((peak - b0) / (t - t0)) * 1000
      speed = inst > 0 && speed > 0 ? ALPHA * inst + (1 - ALPHA) * speed : inst
      t0 = t
      b0 = peak
    }
    return [total > 0 ? (peak / total) * 100 : 0, speed]
  }
}

export const apiUrl = (path: string): string => `${appConfig.apiBase}/api${path}`

export function authHeader(): Record<string, string> {
  const t = token()
  return t ? { Authorization: t } : {}
}

const abortReason = (s: AbortSignal): unknown => s.reason ?? new DOMException('aborted', 'AbortError')

function parse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

/**
 * One request over XMLHttpRequest (fetch cannot report upload progress). Resolves with any HTTP answer; rejects with
 * `NetworkError` when there is none and with the signal's reason when it is aborted.
 */
export function xhrSend(o: {
  method: 'GET' | 'PUT' | 'POST'
  url: string
  headers: Record<string, string>
  body?: Blob | null
  signal: AbortSignal
  onUploadProgress?(loaded: number, total: number): void
}): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    if (o.signal.aborted) return reject(abortReason(o.signal))
    const xhr = new XMLHttpRequest()
    const stop = () => xhr.abort()
    const settle = (fn: () => void) => () => {
      o.signal.removeEventListener('abort', stop)
      fn()
    }
    xhr.open(o.method, o.url)
    for (const [k, v] of Object.entries(o.headers)) xhr.setRequestHeader(k, v)
    if (o.onUploadProgress) xhr.upload.onprogress = (e) => o.onUploadProgress!(e.loaded, e.total)
    xhr.onload = settle(() => resolve({ status: xhr.status, body: parse(xhr.responseText) }))
    xhr.onerror = settle(() => reject(new NetworkError('network error')))
    xhr.onabort = settle(() => reject(abortReason(o.signal)))
    o.signal.addEventListener('abort', stop, { once: true })
    xhr.send(o.body ?? null)
  })
}

/** `PUT /api/fs/put` with the whole file as the body (spec §8.9). */
export async function streamUpload(file: File, dstPath: string, o: UploadOpts, h: UploadHooks): Promise<void> {
  h.onStatus('uploading')
  const meter = createMeter(file.size)
  let backending = false
  const r = await xhrSend({
    method: 'PUT',
    url: apiUrl('/fs/put'),
    headers: {
      ...authHeader(),
      'File-Path': encodeURIComponent(dstPath),
      'As-Task': String(o.asTask),
      'Content-Type': file.type || 'application/octet-stream',
      'Last-Modified': String(file.lastModified),
      Password: o.password,
      Overwrite: String(o.overwrite),
    },
    body: file,
    signal: h.signal,
    onUploadProgress: (loaded) => {
      h.onProgress(...meter(loaded))
      if (!backending && loaded >= file.size) {
        backending = true
        h.onStatus('backending')
      }
    },
  })
  const b = typeof r.body === 'object' ? (r.body as Partial<Resp<unknown>> | null) : null
  if (b?.code !== 200) {
    if (b?.message) throw new Error(b.message)
    throw new UploadError('common.http_error', { status: r.status })
  }
}

import { t } from '~/i18n'

/** Raw endpoint (`/p`, `/sd`) answered with a non-2xx HTTP status. 403 on `/p`: storage refuses proxying. */
export class HttpError extends Error {
  readonly status: number
  constructor(status: number) {
    super(`HTTP ${status}`)
    this.status = status
  }
}

/** `fetch` for raw file streams: maps network failures to `common.network_error` (keeping `cause`) and non-2xx to `HttpError`. */
export async function fetchOk(url: string, init?: RequestInit): Promise<Response> {
  let r: Response
  try {
    r = await fetch(url, init)
  } catch (e) {
    if (init?.signal?.aborted || (e instanceof DOMException && e.name === 'AbortError')) throw e
    throw new Error(t('common.network_error'), { cause: e })
  }
  if (!r.ok) throw new HttpError(r.status)
  return r
}

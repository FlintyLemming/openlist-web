import type { FsGetData } from '~/api/types'
import { appConfig } from '~/config'
import { proxyUrl } from '~/lib/links'
import type { LeaveGuard } from '~/pages/files/location'
import { me, token } from '~/state/session'
import type { IframePreview } from './kind'

/** What the viewer hands each view (one per file; a new file gets a fresh view). */
export interface ViewCtx {
  /** Path below the user's base path. */
  path: string
  folder: string
  data: FsGetData
  writable: () => boolean
  /** Open straight into the editor (a file just created). */
  edit: boolean
  /** Top-bar slot for the view's own controls (see `Tools`). */
  tools: HTMLElement
  /** The file's bytes (`fetchBytes`). */
  bytes(signal: AbortSignal): Promise<ArrayBuffer>
  download(): void
  copyLink(): void
  /** Asked before the viewer leaves this file (close, ←/→, history, another preview). */
  setGuard(fn: LeaveGuard | null): void
  /** Sees keys pressed in the viewer before its own ←, →, Esc; returns true when it handled one. */
  onKey(fn: ((e: KeyboardEvent, typing: boolean) => boolean) | null): void
  iframes: IframePreview[]
  showIframe(i: number): void
}

/** `/p` answered with an HTTP error (OpenList sends an error page with the status). 403: the storage will not proxy it. */
export class HttpError extends Error {
  readonly status: number
  constructor(status: number) {
    super(`HTTP ${status}`)
    this.status = status
  }
}

/**
 * A file's bytes through `/p` with its sign and the user's token: same origin, so no CORS trouble with `/d` redirects to
 * another host (controller ruling, as for readmes). Revalidated, so a file saved a moment ago is not read from the cache.
 */
export async function fetchBytes(path: string, sign: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const url = proxyUrl({ apiBase: appConfig.apiBase, userBasePath: me()?.base_path ?? '/' }, path, sign)
  const r = await fetch(url, { headers: token() ? { Authorization: token() } : {}, cache: 'no-cache', signal })
  if (!r.ok) throw new HttpError(r.status)
  return r.arrayBuffer()
}

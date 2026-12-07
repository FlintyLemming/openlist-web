import { fetchOk, HttpError } from '~/api/raw'
import type { Resp } from '~/api/http'
import type { FsGetData, Obj, VideoPreviewData } from '~/api/types'
import { appConfig } from '~/config'
import { proxyUrl } from '~/lib/links'
import type { LeaveGuard } from '~/pages/files/location'
import { me, token } from '~/state/session'
import type { MenuItem } from '~/ui/Menu'
import type { IframePreview } from './kind'

export { HttpError }

export interface ArchivePolicy {
  /** Whether the user/share may preview archives (`permBit(Perm.ReadArchives)` or `share_archive_preview`). */
  canRead: () => boolean
  /** Whether archive contents load immediately (`preview_archives_by_default` / `share_preview_archives_by_default`). */
  previewByDefault: () => boolean
  /** Whether selective extraction to storage is permitted (`!isShare && permBit(Perm.Decompress)`). */
  canDecompress: () => boolean
  /** True for anonymous share routes (`/@s`). */
  anonymous?: boolean
  /** Backend path passed to `/api/fs/archive/meta` & `/list` (e.g. `/dir/a.zip` or `/@s/{sid}/a.zip`). */
  apiPath: (path: string) => string
  /** Folder password (file space) or share access code (share space). */
  password: (path: string) => string
  /** Share access code to preserve on `/sad` URLs. */
  sharePwd?: () => string
}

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
  /** The file's bytes from the active `ViewerSource` (`fetchBytes` in file space, `/sd` in share space). */
  bytes(signal: AbortSignal): Promise<ArrayBuffer>
  videoPreview?(signal: AbortSignal): Promise<Resp<VideoPreviewData>>
  /** The file's absolute download link (`/d` in file space, `/sd` in share space): what external players are given. */
  link: string
  download(): void
  copyLink(): void
  /** Asked before the viewer leaves this file (close, ←/→, history, another preview). */
  setGuard(fn: LeaveGuard | null): void
  /** Sees keys pressed in the viewer before its own ←, →, Esc; returns true when it handled one. */
  onKey(fn: ((e: KeyboardEvent, typing: boolean) => boolean) | null): void
  /** Extra items appended to the viewer's ⋯ menu / bottom sheet (e.g. text encoding on narrow screens). */
  setMore?(fn: (() => MenuItem[]) | null): void
  /** Disables outer horizontal swipe navigation while an interactive sub-view (such as ArchiveView) is mounted. */
  setSwipeDisabled?(disabled: boolean): void
  iframes: IframePreview[]
  showIframe(i: number): void
  /** The files of the list underneath, in its order (folders included), for views that move on by themselves. */
  listing(): readonly Obj[]
  /** Show another file of the list (asks the leave guard first). `play`: a media view should start it at once. */
  switchTo(o: Obj, play?: boolean): void
  /** This file was reached by `switchTo(…, true)`: start playing whatever the autoplay setting says. */
  autoplay: boolean
  /** Archive preview policy when viewing an archive in file space or share space. */
  archive?: ArchivePolicy
  /** True when rendering an inner file extracted from an archive. */
  inArchive?: boolean
  /** Non-empty when the enclosing archive required a password (suppresses links/iframes/players that would leak `pass=`). */
  archivePass?: string
  /** True when the underlying media URL does not support HTTP Range seeking (`/ae`, `/sad`). */
  noSeek?: boolean
  /** Localized hint displayed for non-seekable archive media streams. */
  noSeekHint?: string
}

/**
 * A file's bytes through `/p` with its sign and the user's token: same origin, so no CORS trouble with `/d` redirects to
 * another host (controller ruling, as for readmes). Revalidated, so a file saved a moment ago is not read from the cache.
 */
export async function fetchBytes(path: string, sign: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const url = proxyUrl({ apiBase: appConfig.apiBase, userBasePath: me()?.base_path ?? '/' }, path, sign)
  const r = await fetchOk(url, { headers: token() ? { Authorization: token() } : {}, cache: 'no-cache', signal })
  return r.arrayBuffer()
}

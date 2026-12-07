import { fsGet, fsVideoPreview } from '~/api/fs'
import type { Resp } from '~/api/http'
import type { FsGetData, Obj, VideoPreviewData } from '~/api/types'
import { basename, dirname } from '~/lib/path'
import { copyLines, linkOf, saveLink } from '~/pages/files/fileOps'
import type { LeaveGuard } from '~/pages/files/location'
import { dir, storedPasswordFor } from '~/state/files'
import { visibleObjs } from '~/state/selection'
import { Perm, permBit, setting, settingBool } from '~/state/session'
import type { MenuItem } from '~/ui/Menu'
import { fetchBytes, type ArchivePolicy, type ViewCtx } from './context'
import type { IframePreview } from './kind'

/** Data source backing `Viewer` (file manager space by default, anonymous share space, or inner archive space). */
export interface ViewerSource {
  get(path: string, signal: AbortSignal): Promise<Resp<FsGetData>>
  bytes(path: string, d: FsGetData, signal: AbortSignal): Promise<ArrayBuffer>
  videoPreview?(path: string, signal: AbortSignal): Promise<Resp<VideoPreviewData>>
  link(path: string, d: Pick<Obj, 'name' | 'sign'>): string
  listing(): readonly Obj[]
  listed(path: string): Obj | undefined
  writable: boolean
  details: boolean
  paged: boolean
  /** Optional address for "Open in new tab" when distinct from `props.path` (share pages). */
  href?(path: string): string
  /** Set `false` to hide "Open in new tab" (inner archive files have no app route). */
  openInTab?: boolean
  /** Archive preview policy when opening archives in this space. */
  archive?: ArchivePolicy
  /** True when rendering a file from inside an archive. */
  inArchive?: boolean
  /** Non-empty when the enclosing archive required a password. */
  archivePass?: string
  /** True when media streaming cannot seek (`/ae`, `/sad`). */
  noSeek?: boolean
  /** Localized hint for non-seekable archive media streams. */
  noSeekHint?: string
}

/** Default viewer source for the file manager space (identical behavior to Phase 1). */
export function fileSource(): ViewerSource {
  return {
    get: (path, signal) => fsGet(path, storedPasswordFor(path), signal),
    bytes: (path, d, signal) => fetchBytes(path, d.sign, signal),
    videoPreview: (path, signal) => fsVideoPreview(path, storedPasswordFor(path), signal),
    link: (path, d) => linkOf(dirname(path), d),
    listing: () => visibleObjs(),
    listed(path) {
      const l = dir.data()
      return l?.path === dirname(path) ? l.allObjs.find((o) => o.name === basename(path)) : undefined
    },
    writable: true,
    details: true,
    paged: true,
    archive: {
      // Backend checks raw bit 12 / 13 directly (even for admins); guests default to 0.
      canRead: () => permBit(Perm.ReadArchives),
      previewByDefault: () => (setting('preview_archives_by_default') === '' ? true : settingBool('preview_archives_by_default')),
      canDecompress: () => permBit(Perm.Decompress),
      apiPath: (path) => path,
      password: (path) => storedPasswordFor(path),
    },
  }
}

export interface BuildViewCtxOpts {
  source: ViewerSource
  path: string
  data: FsGetData
  writable: () => boolean
  edit: boolean
  tools: HTMLElement
  setGuard: (fn: LeaveGuard | null) => void
  onKey: (fn: ((e: KeyboardEvent, typing: boolean) => boolean) | null) => void
  setMore?: (fn: (() => MenuItem[]) | null) => void
  setSwipeDisabled?: (disabled: boolean) => void
  iframes: IframePreview[]
  showIframe: (i: number) => void
  switchTo: (o: Obj, play?: boolean) => void
  autoplay: boolean
}

/** Builds a plain-value `ViewCtx` for a single viewed file. */
export function buildViewCtx(o: BuildViewCtxOpts): ViewCtx {
  const { source, path, data } = o
  const link = source.link(path, data)
  return {
    path,
    folder: dirname(path),
    data,
    writable: () => source.writable && o.writable(),
    edit: o.edit && source.writable,
    tools: o.tools,
    bytes: (signal) => source.bytes(path, data, signal),
    videoPreview: source.videoPreview ? (signal) => source.videoPreview!(path, signal) : undefined,
    link,
    download: () => saveLink(link, data.name),
    copyLink: () => {
      if (!source.archivePass) void copyLines([link])
    },
    setGuard: o.setGuard,
    onKey: o.onKey,
    setMore: o.setMore,
    setSwipeDisabled: o.setSwipeDisabled,
    iframes: o.iframes,
    showIframe: o.showIframe,
    listing: () => source.listing(),
    switchTo: o.switchTo,
    autoplay: o.autoplay,
    archive: source.archive,
    inArchive: source.inArchive,
    archivePass: source.archivePass,
    noSeek: source.noSeek,
    noSeekHint: source.noSeekHint,
  }
}

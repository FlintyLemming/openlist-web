import { fsGet, fsVideoPreview } from '~/api/fs'
import type { Resp } from '~/api/http'
import type { FsGetData, Obj, VideoPreviewData } from '~/api/types'
import { basename, dirname } from '~/lib/path'
import { copyLines, linkOf, saveLink } from '~/pages/files/fileOps'
import type { LeaveGuard } from '~/pages/files/location'
import { dir, storedPasswordFor } from '~/state/files'
import { visibleObjs } from '~/state/selection'
import type { MenuItem } from '~/ui/Menu'
import { fetchBytes, type ViewCtx } from './context'
import type { IframePreview } from './kind'

/** Data source backing `Viewer` (file manager space by default, or anonymous share space). */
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
    copyLink: () => void copyLines([link]),
    setGuard: o.setGuard,
    onKey: o.onKey,
    setMore: o.setMore,
    iframes: o.iframes,
    showIframe: o.showIframe,
    listing: () => source.listing(),
    switchTo: o.switchTo,
    autoplay: o.autoplay,
  }
}

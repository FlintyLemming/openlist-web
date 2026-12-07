import { fsGet, fsList } from '~/api/fs'
import { fetchOk } from '~/api/raw'
import type { Obj } from '~/api/types'
import { appConfig } from '~/config'
import { t } from '~/i18n'
import { shareUrl } from '~/lib/links'
import { basename } from '~/lib/path'
import type { Sel, SelAction } from '~/lib/selection'
import { createTypeahead, findByPrefix } from '~/lib/typeahead'
import { fileKeymap } from '~/pages/files/keyboard'
import type { PackageSource } from '~/pages/files/package/PackageDialog'
import { readmeSelection, type FileViewApi } from '~/pages/files/view'
import type { ViewerSource } from '~/pages/viewer/source'
import { hrefFor } from '~/state/router'
import { settingBool } from '~/state/session'
import type { MenuItem } from '~/ui/Menu'
import { sharePath } from './shareStore'

const emptyStream = () => new ReadableStream<Uint8Array>({ start(c) { c.close() } })

/** Anonymous viewer source for a share: `/api/fs/get` without token and bytes/media through `/sd`. */
export function shareViewerSource(o: { sid: string; code: () => string; listing: () => readonly Obj[] }): ViewerSource {
  const urlOf = (p: string) => shareUrl(appConfig.apiBase, o.sid, p, o.code())
  return {
    async get(p, signal) {
      const r = await fsGet(sharePath(o.sid, p), o.code(), signal, { anonymous: true })
      if (r.code === 200 && r.data) return { ...r, data: { ...r.data, raw_url: urlOf(p) } }
      return r
    },
    async bytes(p, _d, signal) {
      const r = await fetchOk(urlOf(p), { signal })
      return r.arrayBuffer()
    },
    link: (p) => urlOf(p),
    listing: o.listing,
    listed: (p) => o.listing().find((item) => item.name === basename(p)),
    writable: false,
    details: false,
    paged: false,
    href: (p) => hrefFor(appConfig.basePath, sharePath(o.sid, p)),
    archive: {
      canRead: () => settingBool('share_archive_preview'),
      previewByDefault: () => settingBool('share_preview_archives_by_default'),
      canDecompress: () => false,
      anonymous: true,
      apiPath: (p) => sharePath(o.sid, p),
      password: () => o.code(),
      sharePwd: () => o.code(),
    },
  }
}

/** Anonymous package-download source for a share: lists via `/api/fs/list` and downloads via `/sd`. */
export function sharePackageSource(sid: string, code: string): PackageSource {
  return {
    list: (path, signal) => fsList({ path: sharePath(sid, path), password: code, perPage: 0 }, signal, { anonymous: true }),
    link: (f) => shareUrl(appConfig.apiBase, sid, f.path, code),
    async open(f, signal) {
      const r = await fetchOk(shareUrl(appConfig.apiBase, sid, f.path, code), { signal })
      return r.body ?? emptyStream()
    },
  }
}

/** Context-menu items for the current selection on a share folder page. */
export function shareMenuItems(o: {
  picked: readonly Obj[]
  canPreview: boolean
  canPackage: boolean
  onOpen: (item: Obj) => void
  onPreview: (item: Obj) => void
  onDownload: (files: readonly Obj[]) => void
  onPackage: (items: readonly Obj[]) => void
  onCopy: (files: readonly Obj[]) => void
}): MenuItem[] {
  const { picked } = o
  const files = picked.filter((x) => !x.is_dir)
  const items: MenuItem[] = []
  if (picked.length === 1 && picked[0]!.is_dir) {
    items.push({ id: 'open', label: t('act.open'), shortcut: 'Enter', onSelect: () => o.onOpen(picked[0]!) })
  }
  if (o.canPreview && picked.length === 1 && !picked[0]!.is_dir) {
    items.push({ id: 'preview', label: t('share.preview'), onSelect: () => o.onPreview(picked[0]!) })
  }
  if (files.length) items.push({ id: 'download', label: t('share.download'), icon: 'download', onSelect: () => o.onDownload(files) })
  if (o.canPackage && (picked.length > 1 || picked.some((x) => x.is_dir))) {
    items.push({ id: 'package', label: t('act.packageDownload'), icon: 'download', onSelect: () => o.onPackage(picked) })
  }
  if (files.length) items.push({ id: 'copy', label: t('share.copy_links'), icon: 'link', onSelect: () => o.onCopy(files) })
  return items
}

/** Read-only keyboard handler for a share folder list (ignores write commands). */
export function createShareKeys(o: {
  view: () => FileViewApi | undefined
  sel: () => Sel
  order: () => readonly string[]
  objs: () => readonly Obj[]
  selected: () => readonly Obj[]
  dispatch: (a: SelAction) => void
  onOpen: (item: Obj) => void
  onUp: () => void
}): (e: KeyboardEvent) => void {
  const typeahead = createTypeahead()
  return (e) => {
    const k = fileKeymap(e, o.view()?.metrics())
    if (!k) return
    const text = readmeSelection()
    if (text && 'command' in k && (k.command === 'copy' || k.command === 'cut' || k.command === 'selectAll')) return
    text?.removeAllRanges()
    e.preventDefault()
    if ('action' in k) {
      o.dispatch(k.action)
      if (k.action.t !== 'all' && k.action.t !== 'clear') {
        const cur = o.sel().cursor
        if (cur) o.view()?.reveal(cur)
      }
    } else if ('type' in k) {
      const hit = findByPrefix(o.order(), typeahead(k.type), o.sel().cursor)
      if (hit) {
        o.dispatch({ t: 'click', name: hit })
        o.view()?.reveal(hit)
      }
    } else if (k.command === 'open') {
      const picked = o.selected()
      const target = picked.length === 1 ? picked[0] : o.objs().find((item) => item.name === o.sel().cursor)
      if (target) o.onOpen(target)
    } else if (k.command === 'up') o.onUp()
    else if (k.command === 'selectAll') o.dispatch({ t: 'all' })
  }
}

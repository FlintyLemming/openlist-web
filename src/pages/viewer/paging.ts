import type { Obj } from '~/api/types'
import { dir } from '~/state/files'
import { visibleObjs } from '~/state/selection'
import { setting, settingNum } from '~/state/session'
import { neighbor } from './kind'

/*
 * Paged folders (pagination_type load_more, auto_load_more, pagination): the listing underneath holds only some of the
 * folder's items. The viewer's 序号 / 总数 and ←/→ cover the whole folder (spec §9.1), so they look past them.
 */

const pagination = () => setting('pagination_type') === 'pagination'

/**
 * Items of `folder` that the listing does not hold: on the pages before it (pagination) and after it. They count as
 * files, since what they are is not known until they load; once every page is in, the count is exact.
 */
export function unloaded(folder: string): { before: number; after: number } {
  const d = dir.data()
  if (!d || d.path !== folder) return { before: 0, after: 0 }
  const before = pagination() ? (d.page - 1) * settingNum('default_page_size', 30) : 0
  return { before, after: d.hasMore ? Math.max(0, d.total - before - d.allObjs.length) : 0 }
}

/** True when `folder` has pages not loaded in direction `delta` (1: later, -1: earlier). */
export function beyond(folder: string, delta: 1 | -1): boolean {
  const d = dir.data()
  if (!d || d.path !== folder) return false
  return delta > 0 ? d.hasMore : pagination() && d.page > 1
}

/**
 * The file `delta` steps from `name` once the loaded ones end. Load more: the next page is appended and the list,
 * sorted again, is searched again, until a file follows or the folder ends. Pagination: the listing turns to the next
 * (or previous) page and its first (or last) file is taken; `page` says which page that is. null when there is none,
 * a page does not load, or `still()` (the viewer is still on that file) stops holding; while it holds, a page turned
 * for nothing (no file there, or it failed to load) is turned back.
 */
export async function stepBeyond(folder: string, name: string, delta: 1 | -1, still: () => boolean): Promise<{ o: Obj; page?: number } | null> {
  const start = dir.data()
  if (!start || start.path !== folder) return null
  if (!pagination()) {
    for (let d = start; delta > 0 && d.hasMore; ) {
      await dir.loadMore()
      const now = dir.data()
      if (!still() || !now || now === d || now.path !== folder) return null // refused, failed or superseded
      const o = neighbor(visibleObjs(), name, delta)
      if (o) return { o }
      d = now
    }
    return null
  }
  for (let page = start.page + delta, d = start; page >= 1 && (delta < 0 || d.hasMore); page += delta) {
    await dir.open(folder, { page })
    if (!still()) return null
    const now = dir.data()
    if (!now || now.path !== folder || now.page !== page) break
    const files = visibleObjs().filter((o) => !o.is_dir)
    const o = delta > 0 ? files[0] : files[files.length - 1]
    if (o) return { o, page }
    d = now
  }
  if (dir.data() !== start) void dir.open(folder, { page: start.page })
  return null
}

import type { Resp } from '~/api/http'
import { t } from '~/i18n'
import { normalizePath } from '~/lib/path'
import { dir } from '~/state/files'
import { navigate } from '~/state/router'
import { setting } from '~/state/session'
import { reloadTree } from '~/ui/FolderTree'
import { toast } from '~/ui/Toast'

/** True (after telling the user why) when the request did not succeed. */
export function failed(r: Resp<unknown>): boolean {
  if (r.code === 200) return false
  if (r.code !== -1) toast.error(r.message || t('ops.failed'))
  return true
}

/** Copy, move and decompress answer with the background tasks they started, if any. */
export function noteTasks(r: Resp<unknown>): void {
  const tasks = (r.data as { tasks?: unknown[] } | null)?.tasks
  if (tasks?.length) toast.info(t('ops.taskCreated'), { label: t('ops.view_tasks'), onClick: () => navigate('/@transfer') })
}

/**
 * After a change inside `dirs`: forget their cached listings, bring the folder tree up to date and re-list the folder on
 * screen if it is one of them, in place (scroll, cursor and selection stay). `gone` are folders that were deleted, renamed
 * or moved away or over: they and everything beneath them leave the cache. `deepTree` also refreshes every loaded folder
 * below `dirs` and forgets their cached listings, for sweeping changes (remove empty folders).
 */
export async function refreshDirs(raw: string[], o: { deepTree?: boolean; gone?: string[] } = {}): Promise<void> {
  const dirs = raw.map(normalizePath)
  dir.invalidate(...dirs)
  if (o.deepTree) dir.invalidateTree(...dirs)
  if (o.gone?.length) dir.invalidateTree(...o.gone)
  const cur = dir.data()
  const tree = reloadTree(dirs, o.deepTree)
  if (cur && dirs.includes(cur.path)) {
    // Pagination keeps its page; load-more re-fetches the pages shown so far; "all" is one request.
    const paged = setting('pagination_type') === 'pagination'
    await dir.open(cur.path, { page: paged ? cur.page : 1, span: paged ? 1 : cur.page, refresh: true, silent: true })
  }
  await tree
}

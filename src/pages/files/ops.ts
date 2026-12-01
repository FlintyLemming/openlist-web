import type { Resp } from '~/api/http'
import { taskInfo } from '~/api/task'
import { t } from '~/i18n'
import { normalizePath } from '~/lib/path'
import { dir } from '~/state/files'
import { navigate } from '~/state/router'
import { account, setting } from '~/state/session'
import { forgetTree, reloadTree } from '~/ui/FolderTree'
import { toast } from '~/ui/Toast'

/** True (after telling the user why) when the request did not succeed. */
export function failed(r: Resp<unknown>): boolean {
  if (r.code === 200) return false
  if (r.code !== -1) toast.error(r.message || t('ops.failed'))
  return true
}

/**
 * Copy, move and decompress answer with the background tasks they started, if any: copy and move as `tasks`,
 * decompress as `task`. Tells the user and returns their ids.
 */
export function noteTasks(r: Resp<unknown>): string[] {
  const d = r.data as { tasks?: { id?: string }[]; task?: { id?: string }[] } | null
  const tasks = d?.tasks ?? d?.task ?? []
  if (tasks.length) toast.info(t('ops.taskCreated'), { label: t('ops.view_tasks'), onClick: () => navigate('/@transfer') })
  return tasks.flatMap((x) => (typeof x?.id === 'string' ? [x.id] : []))
}

/** Pending, running, canceling, failing and the two retry states: the task is not over yet. */
const RUNNING = new Set([0, 1, 3, 6, 8, 9])
const POLL_LIMIT = 10 * 60_000

/**
 * Resolves once the background tasks of `type` are over, asking every few seconds (sooner at first), or when the server
 * cannot tell (an answer other than 200) or after ten minutes. False if another account signed in meanwhile: what it
 * would refresh is not theirs.
 */
export async function afterTasks(type: string, ids: readonly string[]): Promise<boolean> {
  const who = account()
  const until = Date.now() + POLL_LIMIT
  let left = [...ids]
  for (let i = 0; left.length && Date.now() < until; i++) {
    await new Promise((r) => setTimeout(r, Math.min(500 * 2 ** i, 3000)))
    if (account() !== who) return false
    const rs = await Promise.all(left.map((id) => taskInfo(type, id)))
    if (account() !== who) return false
    if (rs.some((r) => r.code !== 200)) break
    left = left.filter((_, k) => RUNNING.has(rs[k]!.data.state))
  }
  return true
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
  if (o.gone?.length) {
    dir.invalidateTree(...o.gone)
    forgetTree(o.gone)
  }
  const cur = dir.data()
  const tree = reloadTree(dirs, o.deepTree)
  if (cur && dirs.includes(cur.path)) {
    // Pagination keeps its page; load-more re-fetches the pages shown so far; "all" is one request.
    const paged = setting('pagination_type') === 'pagination'
    await dir.open(cur.path, { page: paged ? cur.page : 1, span: paged ? 1 : cur.page, refresh: true, silent: true })
  }
  await tree
}

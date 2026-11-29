import type { Resp } from '~/api/http'
import { t } from '~/i18n'
import { normalizePath } from '~/lib/path'
import { dir } from '~/state/files'
import { navigate } from '~/state/router'
import { setting } from '~/state/session'
import { reloadTree } from '~/ui/FolderTree'
import { toast } from '~/ui/Toast'

let held: { keyboard: boolean } | null = null

/** Remembers whether the file list has focus now: re-listing remounts it, and the keys should keep working after. */
export function holdListFocus(): void {
  const list = document.activeElement?.closest('.ft, .fg')
  held = list ? { keyboard: list.classList.contains('kbd') } : null
}

/** Called by a freshly mounted list: whether it should take the focus the previous list had. */
export function takeListFocus(): { keyboard: boolean } | null {
  const h = held
  held = null
  return h
}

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
 * After a change inside `dirs`: forget their cached listings, bring the folder tree up to date and re-list the
 * folder on screen if it is one of them (`deepTree` also refreshes every loaded folder below, for sweeping changes).
 */
export async function refreshDirs(raw: string[], o: { deepTree?: boolean } = {}): Promise<void> {
  const dirs = raw.map(normalizePath)
  dir.invalidate(...dirs)
  const cur = dir.data()
  const tree = reloadTree(dirs, o.deepTree)
  if (cur && dirs.includes(cur.path)) {
    // Pagination keeps its page; the other modes start over from the first page.
    const page = setting('pagination_type') === 'pagination' ? cur.page : 1
    await dir.open(cur.path, { page, refresh: true })
  }
  held = null
  await tree
}

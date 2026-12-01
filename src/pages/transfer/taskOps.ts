import { taskActSome, taskClear } from '~/api/task'
import { t, type DictKey } from '~/i18n'
import { canCancel, canDelete, canRetry, splitByType, TYPES_OF, type Category } from '~/lib/task-state'
import { copyLines } from '~/pages/files/fileOps'
import { prefs } from '~/state/prefs'
import { navigate } from '~/state/router'
import { tasks } from '~/state/tasks'
import { isActive, uploadQueue, type UploadStatus } from '~/state/uploads'
import { confirmDialog } from '~/ui/Dialog'
import type { MenuItem } from '~/ui/Menu'
import { toast } from '~/ui/Toast'
import type { Row, TaskRow } from './rows'

export type Op = 'retry' | 'cancel' | 'delete'
export type ClearOp = 'clear_succeeded' | 'clear_done' | 'retry_failed'

export interface Picked {
  tasks: TaskRow[]
  local: string[]
}

export interface OpResult {
  done: number
  skipped: number
  errors: string[]
}

export interface OpDeps {
  some: typeof taskActSome
  clear: typeof taskClear
  queue: Pick<typeof uploadQueue, 'retry' | 'cancel' | 'remove' | 'clearFinished' | 'uploads'>
  uploadOpts: () => { overwrite: boolean; asTask: boolean }
}

const defaultDeps: OpDeps = {
  some: taskActSome,
  clear: taskClear,
  queue: uploadQueue,
  uploadOpts: () => ({ overwrite: prefs.uploadOverwrite, asTask: prefs.uploadAsTask }),
}

export const CAT_LABEL: Record<Category, DictKey> = {
  all: 'transfer.cat_all',
  offline: 'transfer.cat_offline',
  upload: 'transfer.cat_upload',
  copy: 'transfer.cat_copy',
  decompress: 'transfer.cat_decompress',
}

export function taskEligible(op: Op, state: number): boolean {
  if (op === 'retry') return canRetry(state)
  if (op === 'cancel') return canCancel(state)
  return canDelete(state)
}

export function localEligible(op: Op, s: UploadStatus): boolean {
  if (op === 'retry') return s === 'error' || s === 'canceled'
  if (op === 'cancel') return isActive(s)
  return !isActive(s)
}

export function picked(rows: readonly Row[], selected: ReadonlySet<string>): Picked {
  const tasks: TaskRow[] = []
  const local: string[] = []
  const seenTask = new Set<string>()
  const seenLocal = new Set<string>()
  const addTask = (r: TaskRow) => {
    if (!seenTask.has(r.key)) {
      seenTask.add(r.key)
      tasks.push(r)
    }
  }
  for (const r of rows) {
    if (r.kind === 'group') {
      if (selected.has(r.key)) {
        for (const m of r.members) addTask(m)
      } else {
        for (const m of r.members) if (selected.has(m.key)) addTask(m)
      }
    } else if (r.kind === 'task') {
      if (selected.has(r.key)) addTask(r)
    } else if (selected.has(r.key) && !seenLocal.has(r.id)) {
      seenLocal.add(r.id)
      local.push(r.id)
    }
  }
  return { tasks, local }
}

export function pickedRow(r: Row): Picked {
  if (r.kind === 'group') return { tasks: [...r.members], local: [] }
  if (r.kind === 'task') return { tasks: [r], local: [] }
  return { tasks: [], local: [r.id] }
}

export function allows(op: Op, p: Picked, deps: OpDeps = defaultDeps): boolean {
  if (p.tasks.some((r) => taskEligible(op, r.task.state))) return true
  if (!p.local.length) return false
  const byId = new Map(deps.queue.uploads().map((u) => [u.id, u.status]))
  return p.local.some((id) => {
    const s = byId.get(id)
    return s !== undefined && localEligible(op, s)
  })
}

export function eligibleCount(op: Op, p: Picked, deps: OpDeps = defaultDeps): number {
  let n = p.tasks.filter((r) => taskEligible(op, r.task.state)).length
  if (p.local.length) {
    const byId = new Map(deps.queue.uploads().map((u) => [u.id, u.status]))
    for (const id of p.local) {
      const s = byId.get(id)
      if (s !== undefined && localEligible(op, s)) n++
    }
  }
  return n
}

export async function runOp(op: Op, p: Picked, deps: OpDeps = defaultDeps): Promise<OpResult> {
  const okTasks = p.tasks.filter((r) => taskEligible(op, r.task.state))
  let done = 0
  let skipped = p.tasks.length - okTasks.length
  const errors: string[] = []

  const byType = splitByType(okTasks.map((r) => ({ type: r.type, id: r.task.id })))
  for (const [type, ids] of byType) {
    const res = await deps.some(type, op, ids)
    if (res.code !== 200) {
      errors.push(res.message || t('ops.failed'))
    } else {
      const map = res.data ?? {}
      const bad = Object.values(map).filter(Boolean)
      const failedCount = Object.keys(map).length
      done += Math.max(0, ids.length - failedCount)
      errors.push(...bad)
    }
  }

  if (p.local.length) {
    const byId = new Map(deps.queue.uploads().map((u) => [u.id, u.status]))
    const opts = deps.uploadOpts()
    for (const id of p.local) {
      const s = byId.get(id)
      if (s === undefined || !localEligible(op, s)) {
        skipped++
        continue
      }
      if (op === 'retry') deps.queue.retry(id, opts)
      else if (op === 'cancel') deps.queue.cancel(id)
      else deps.queue.remove(id)
      done++
    }
  }

  return { done, skipped, errors }
}

export async function runClear(
  op: ClearOp,
  cat: Category,
  rows: readonly Row[],
  deps: OpDeps = defaultDeps,
): Promise<OpResult> {
  const types = TYPES_OF[cat]
  const typeSet = new Set(types)
  let done = 0
  const errors: string[] = []

  for (const type of types) {
    const res = await deps.clear(type, op)
    if (res.code !== 200) errors.push(res.message || t('ops.failed'))
    else done++
  }

  if (op === 'clear_succeeded') {
    const canceled: { type: TaskRow['type']; id: string }[] = []
    const collect = (r: TaskRow) => {
      if (r.task.state === 4 && typeSet.has(r.type)) canceled.push({ type: r.type, id: r.task.id })
    }
    for (const r of rows) {
      if (r.kind === 'task') collect(r)
      else if (r.kind === 'group') for (const m of r.members) collect(m)
    }
    for (const [type, ids] of splitByType(canceled)) {
      const res = await deps.some(type, 'delete', ids)
      if (res.code !== 200) errors.push(res.message || t('ops.failed'))
      else if (res.data) errors.push(...Object.values(res.data).filter(Boolean))
    }
  }

  if (cat === 'all' || cat === 'upload') {
    const ups = [...deps.queue.uploads()]
    if (op === 'clear_succeeded') {
      deps.queue.clearFinished()
      for (const u of ups) if (u.status === 'canceled') deps.queue.remove(u.id)
    } else if (op === 'clear_done') {
      deps.queue.clearFinished()
      for (const u of ups) if (u.status === 'canceled' || u.status === 'error') deps.queue.remove(u.id)
    } else {
      const opts = deps.uploadOpts()
      for (const u of ups) if (u.status === 'error') deps.queue.retry(u.id, opts)
    }
  }

  return { done, skipped: 0, errors }
}

export function reportResult(res: OpResult): void {
  if (res.errors.length > 0) {
    const msg =
      res.errors.length > 1 ? `${res.errors[0]} ${t('task.more_errors', { n: res.errors.length })}` : res.errors[0]!
    toast.error(msg)
  }
  if (res.skipped > 0) toast.info(t('task.skipped', { n: res.skipped }))
}

export async function confirmAndRunOp(op: Op, p: Picked): Promise<void> {
  if (op === 'delete') {
    const n = eligibleCount('delete', p)
    if (n === 0) return
    const ok = await confirmDialog({
      title: t('task.delete_title'),
      message: t('task.delete_msg', { n }),
      okText: t('task.delete'),
      danger: true,
    })
    if (!ok) return
  }
  const affected = [...new Set(p.tasks.filter((r) => taskEligible(op, r.task.state)).map((r) => r.type))]
  const res = await runOp(op, p)
  if (affected.length) await Promise.all([tasks.refreshUndone(affected), tasks.refreshDone(affected)])
  reportResult(res)
}

export async function confirmAndClear(op: ClearOp, cat: Category, rows: readonly Row[], admin: boolean): Promise<void> {
  if (admin) {
    const catName = t(CAT_LABEL[cat])
    const retry = op === 'retry_failed'
    const titleKey = retry ? 'task.retry_failed' : op === 'clear_succeeded' ? 'task.clear_succeeded' : 'task.clear_done'
    const ok = await confirmDialog({
      title: t(titleKey),
      message: t(retry ? 'task.retry_all_users' : 'task.clear_all_users', { cat: catName }),
      okText: retry ? t('task.retry_failed') : t('common.ok'),
      danger: !retry,
    })
    if (!ok) return
  }
  const res = await runClear(op, cat, rows)
  const ts = TYPES_OF[cat]
  await Promise.all([tasks.refreshUndone(ts), tasks.refreshDone(ts)])
  reportResult(res)
}

export function buildTaskMenu(p: Picked, destPath: string | null): MenuItem[] {
  const items: MenuItem[] = []
  if (allows('retry', p)) items.push({ id: 'retry', label: t('task.retry'), icon: 'retry', onSelect: () => void confirmAndRunOp('retry', p) })
  if (allows('cancel', p)) items.push({ id: 'cancel', label: t('task.cancel'), icon: 'stop', onSelect: () => void confirmAndRunOp('cancel', p) })
  const urls = [...new Set(p.tasks.map((r) => r.url).filter((u): u is string => !!u))]
  if (urls.length) items.push({ id: 'copyLink', label: t('task.copy_link'), icon: 'link', onSelect: () => void copyLines(urls) })
  if (allows('delete', p)) {
    items.push({ id: 'delete', label: t('task.delete'), icon: 'delete', danger: true, onSelect: () => void confirmAndRunOp('delete', p) })
  }
  if (destPath) items.push({ id: 'openDest', label: t('task.open_dest'), icon: 'folder', onSelect: () => navigate(destPath) })
  return items
}

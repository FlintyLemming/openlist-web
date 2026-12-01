import type { TaskInfo, TaskType } from '~/api/task'
import type { DictKey } from '~/i18n'
import { fileKind, type FileKind } from '~/lib/filetype'
import { belowBase, parseTaskName, redactTaskName, taskDest, taskTitle, taskUrl, type ParsedTask } from '~/lib/task-name'
import { compareTasks, matchesFilter, type Category, type Filter, type Phase } from '~/lib/task-state'
import type { UploadItem, UploadStatus } from '~/state/uploads'
import type { IconName } from '~/ui/Icon'

export interface Dest {
  text: string
  path: string | null
}

export interface TaskRow {
  kind: 'task'
  key: string
  type: TaskType
  task: TaskInfo
  parsed: ParsedTask
  name: string
  icon: FileKind
  dest: Dest
  url: string | null
}

export interface GroupRow {
  kind: 'group'
  key: string
  name: string
  members: TaskRow[]
  state: number
  done: number
  total: number
  dest: Dest
}

export interface LocalRow {
  kind: 'local'
  key: string
  id: string
}

export type Row = TaskRow | GroupRow | LocalRow

export interface StateView {
  label: DictKey
  tone: 'dl' | 'tr' | 'wait' | 'err' | 'ok' | 'off'
  icon: IconName | null
  bar: 'blue' | 'teal' | 'green'
}

export function categoryOfSub(sub: string): Category {
  if (sub === 'offline' || sub === 'upload' || sub === 'copy' || sub === 'decompress') return sub
  return 'all'
}

export function groupState(states: readonly number[]): number {
  if (states.includes(1)) return 1
  if (states.some((s) => s === 0 || s === 8 || s === 9)) return 0
  if (states.some((s) => s === 5 || s === 6)) return 5
  if (states.includes(3)) return 3
  if (states.includes(7)) return 7
  if (states.includes(4)) return 4
  return 2
}

export function groupBytes(members: readonly TaskRow[]): { sent: number; total: number } {
  let sent = 0
  let total = 0
  for (const m of members) {
    const tb = m.task.total_bytes
    if (!Number.isFinite(tb) || tb <= 0) continue
    total += tb
    sent += m.task.state === 2 ? tb : Math.min(tb, Math.max(0, (m.task.progress / 100) * tb))
  }
  return { sent, total }
}

function stripLead(p: string): string {
  return p === '/' ? '/' : p.replace(/^\/+/, '')
}

function destOf(serverPath: string | null, base: string): Dest {
  if (!serverPath) return { text: '', path: null }
  const rel = belowBase(serverPath, base)
  if (rel !== null) return { text: stripLead(rel), path: rel }
  return { text: stripLead(serverPath), path: null }
}

function repTask(r: TaskRow | GroupRow): TaskInfo {
  return r.kind === 'group' ? r.members[0]!.task : r.task
}

export function taskRows(entries: readonly { type: TaskType; task: TaskInfo }[], base: string): (TaskRow | GroupRow)[] {
  const plain: (TaskRow | GroupRow)[] = []
  const groups = new Map<string, TaskRow[]>()

  for (const { type, task } of entries) {
    const safeName = redactTaskName(type, task.name)
    const safeTask = safeName === task.name ? task : { ...task, name: safeName }
    const parsed = parseTaskName(type, safeName)
    const name = taskTitle(parsed)
    const row: TaskRow = {
      kind: 'task',
      key: `${type}:${task.id}`,
      type,
      task: safeTask,
      parsed,
      name,
      icon: fileKind({ is_dir: false, type: 0, name }),
      dest: destOf(taskDest(parsed), base),
      url: taskUrl(parsed),
    }
    if (type === 'offline_download_transfer' && parsed.kind === 'transfer' && parsed.uuid) {
      const list = groups.get(parsed.uuid)
      if (list) list.push(row)
      else groups.set(parsed.uuid, [row])
    } else {
      plain.push(row)
    }
  }

  for (const [uuid, members] of groups) {
    if (members.length === 1) {
      plain.push(members[0]!)
      continue
    }
    members.sort((a, b) => compareTasks(a.task, b.task))
    const done = members.reduce((n, m) => n + (m.task.state === 2 ? 1 : 0), 0)
    const state = groupState(members.map((m) => m.task.state))
    let name = members[0]!.name
    let dest = members[0]!.dest
    for (const m of members) {
      if (m.parsed.kind === 'transfer' && m.parsed.group) {
        name = m.parsed.group
        break
      }
    }
    for (const m of members) {
      if (m.dest.text.length < dest.text.length) dest = m.dest
    }
    plain.push({ kind: 'group', key: `group:${uuid}`, name, members, state, done, total: members.length, dest })
  }

  plain.sort((a, b) => compareTasks(repTask(a), repTask(b)))
  return plain
}

export function withLocal(
  rows: (TaskRow | GroupRow)[],
  uploads: readonly Pick<UploadItem, 'id'>[],
  cat: Category,
): Row[] {
  if (cat !== 'all' && cat !== 'upload') return rows
  if (!uploads.length) return rows
  return [...uploads.map((u): LocalRow => ({ kind: 'local', key: `local:${u.id}`, id: u.id })), ...rows]
}

export function localPhase(s: UploadStatus): Phase {
  if (s === 'done' || s === 'canceled') return 'finished'
  if (s === 'error') return 'failed'
  return 'running'
}

export function visibleRows(
  rows: readonly Row[],
  o: { filter: Filter; expanded: ReadonlySet<string>; statusOf(id: string): UploadStatus },
): { row: Row; depth: 0 | 1 }[] {
  const out: { row: Row; depth: 0 | 1 }[] = []
  for (const row of rows) {
    if (row.kind === 'local') {
      if (o.filter === 'all' || localPhase(o.statusOf(row.id)) === o.filter) out.push({ row, depth: 0 })
    } else if (row.kind === 'task') {
      if (matchesFilter(row.task.state, o.filter)) out.push({ row, depth: 0 })
    } else {
      const matched = row.members.filter((m) => matchesFilter(m.task.state, o.filter))
      if (matched.length) {
        out.push({ row, depth: 0 })
        if (o.expanded.has(row.key)) {
          for (const m of matched) out.push({ row: m, depth: 1 })
        }
      }
    }
  }
  return out
}

export function filterCounts(states: readonly Phase[]): Record<Filter, number> {
  let running = 0
  let failed = 0
  let finished = 0
  for (const s of states) {
    if (s === 'running') running++
    else if (s === 'failed') failed++
    else finished++
  }
  return { all: states.length, running, failed, finished }
}

export function stateView(type: TaskType, t: Pick<TaskInfo, 'state' | 'status'>): StateView {
  switch (t.state) {
    case 2:
      return { label: 'task.st_done', tone: 'ok', icon: null, bar: 'green' }
    case 4:
      return { label: 'task.st_canceled', tone: 'off', icon: null, bar: 'green' }
    case 5:
    case 6:
    case 7:
      return { label: 'task.st_failed', tone: 'err', icon: null, bar: 'blue' }
    case 3:
      return { label: 'task.st_canceling', tone: 'wait', icon: null, bar: 'blue' }
    case 1:
      if (type === 'offline_download' && /seeding/i.test(t.status)) {
        return { label: 'task.st_seeding', tone: 'tr', icon: 'upload', bar: 'teal' }
      }
      if (type === 'offline_download') return { label: 'task.st_downloading', tone: 'dl', icon: 'download', bar: 'blue' }
      if (type === 'offline_download_transfer' || type === 'decompress_upload') {
        return { label: 'task.st_transferring', tone: 'tr', icon: 'upload', bar: 'teal' }
      }
      if (type === 'upload') return { label: 'task.st_uploading', tone: 'dl', icon: 'upload', bar: 'blue' }
      if (type === 'copy') return { label: 'task.st_copying', tone: 'dl', icon: 'copy', bar: 'blue' }
      if (type === 'move') return { label: 'task.st_moving', tone: 'dl', icon: 'move', bar: 'blue' }
      return { label: 'task.st_decompressing', tone: 'dl', icon: 'archive', bar: 'blue' }
    default:
      return { label: 'task.st_waiting', tone: 'wait', icon: null, bar: 'blue' }
  }
}

export function localView(s: UploadStatus): StateView {
  switch (s) {
    case 'pending':
      return { label: 'task.st_waiting', tone: 'wait', icon: null, bar: 'blue' }
    case 'uploading':
      return { label: 'task.st_uploading', tone: 'dl', icon: 'upload', bar: 'blue' }
    case 'backending':
      return { label: 'upload.st_backending', tone: 'tr', icon: 'upload', bar: 'teal' }
    case 'done':
      return { label: 'task.st_done', tone: 'ok', icon: null, bar: 'green' }
    case 'error':
      return { label: 'task.st_failed', tone: 'err', icon: null, bar: 'blue' }
    case 'canceled':
      return { label: 'task.st_canceled', tone: 'off', icon: null, bar: 'green' }
  }
}

import type { TaskInfo, TaskType } from '~/api/task'
import { locale, type Locale } from '~/i18n'

export type Category = 'all' | 'offline' | 'upload' | 'copy' | 'decompress'

export const ALL_TYPES: readonly TaskType[] = [
  'offline_download',
  'offline_download_transfer',
  'upload',
  'copy',
  'move',
  'decompress',
  'decompress_upload',
]

export const TYPES_OF: Record<Category, readonly TaskType[]> = {
  all: ALL_TYPES,
  offline: ['offline_download', 'offline_download_transfer'],
  upload: ['upload'],
  copy: ['copy', 'move'],
  decompress: ['decompress', 'decompress_upload'],
}

export function categoryOf(t: TaskType): Exclude<Category, 'all'> {
  if (t === 'offline_download' || t === 'offline_download_transfer') return 'offline'
  if (t === 'upload') return 'upload'
  if (t === 'copy' || t === 'move') return 'copy'
  return 'decompress'
}

export type Phase = 'running' | 'failed' | 'finished'
export type Filter = 'all' | Phase

/** Maps OpenList tache states (0..9) to UI phase groups; unknown states count as running. */
export function phaseOf(state: number): Phase {
  if (state === 2 || state === 4) return 'finished'
  if (state === 5 || state === 6 || state === 7) return 'failed'
  return 'running'
}

export function matchesFilter(state: number, f: Filter): boolean {
  return f === 'all' || phaseOf(state) === f
}

export const canCancel = (state: number): boolean =>
  state === 0 || state === 1 || state === 5 || state === 6 || state === 8 || state === 9

export const canRetry = (state: number): boolean => state === 7

export const canDelete = (state: number): boolean => state === 2 || state === 4 || state === 7

export function runningCount(ts: Iterable<{ state: number }>): number {
  let n = 0
  for (const t of ts) if (phaseOf(t.state) === 'running') n++
  return n
}

const collators = new Map<Locale, Intl.Collator>()
function collator(): Intl.Collator {
  const l = locale()
  let c = collators.get(l)
  if (!c) {
    c = new Intl.Collator(l, { numeric: true, sensitivity: 'base' })
    collators.set(l, c)
  }
  return c
}

function sortTier(state: number): number {
  if (state === 1) return 0
  if (state === 0 || state === 8 || state === 9) return 1
  if (state === 3 || state === 5 || state === 6) return 2
  if (state === 7) return 3
  if (state === 2 || state === 4) return 4
  return 1
}

function compareTimeDesc(a: string | null, b: string | null): number {
  if (a === b) return 0
  if (a === null) return -1
  if (b === null) return 1
  const ta = Date.parse(a)
  const tb = Date.parse(b)
  if (Number.isFinite(ta) && Number.isFinite(tb)) return tb - ta
  return b < a ? -1 : b > a ? 1 : 0
}

export function compareTasks(a: TaskInfo, b: TaskInfo): number {
  const ta = sortTier(a.state)
  const tb = sortTier(b.state)
  if (ta !== tb) return ta - tb
  const timeCmp = ta < 3 ? compareTimeDesc(a.start_time, b.start_time) : compareTimeDesc(a.end_time, b.end_time)
  if (timeCmp !== 0) return timeCmp
  const nameCmp = collator().compare(a.name, b.name)
  if (nameCmp !== 0) return nameCmp
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

export function splitByType<T extends { type: TaskType; id: string }>(xs: readonly T[]): Map<TaskType, string[]> {
  const map = new Map<TaskType, string[]>()
  for (const item of xs) {
    const list = map.get(item.type)
    if (list) list.push(item.id)
    else map.set(item.type, [item.id])
  }
  return map
}

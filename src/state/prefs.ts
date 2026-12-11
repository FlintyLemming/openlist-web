import { createStore } from 'solid-js/store'
import { DELETE_POLICIES, type DeletePolicy } from '~/api/offline'
import { readJSON, writeJSON } from '~/lib/storage'
import type { SortKey, SortState } from '~/lib/sort'

export interface Prefs {
  sort: SortState
  mixFolders: boolean
  rowHeight: 24 | 28 | 36
  view: 'list' | 'grid'
  treeWidth: number
  treeCollapsed: boolean
  colWidths: { size: number; type: number; modified: number; created: number }
  showCreated: boolean
  uploadOverwrite: boolean
  uploadAsTask: boolean
  expanded: string[]
  readmeCollapsed: boolean
  offlineTool: string
  offlinePolicy: DeletePolicy
}

const KEY = 'olw.prefs'

/** The folder tree's width range (its splitter) and a table column's. */
export const TREE_MIN = 160
export const TREE_MAX = 400
export const COL_MIN = 48
export const COL_MAX = 480

export const defaultPrefs = (): Prefs => ({
  sort: { key: 'name', dir: 'asc' },
  mixFolders: false,
  rowHeight: 28,
  view: 'list',
  treeWidth: 220,
  treeCollapsed: false,
  colWidths: { size: 92, type: 124, modified: 148, created: 148 },
  showCreated: false,
  uploadOverwrite: false,
  uploadAsTask: false,
  expanded: [],
  readmeCollapsed: false,
  offlineTool: '',
  offlinePolicy: 'delete_on_upload_succeed',
})

type Raw = Record<string, unknown>
const obj = (v: unknown): Raw => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {})
const oneOf = <T>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d)
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d)
const width = (v: unknown, min: number, max: number, d: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d
const SORT_KEYS: readonly (SortKey | null)[] = ['name', 'size', 'type', 'modified', 'created', null]

/**
 * Saved preferences as far as they make sense: a field that is missing, of the wrong type or out of range gets its
 * default, so storage that is corrupt or edited by hand ('null', a stray string) never stops the app from starting.
 */
export function readPrefs(saved: unknown): Prefs {
  const d = defaultPrefs()
  const s = obj(saved)
  const sort = obj(s.sort)
  const cols = obj(s.colWidths)
  const col = (k: keyof Prefs['colWidths']) => width(cols[k], COL_MIN, COL_MAX, d.colWidths[k])
  return {
    sort: { key: 'key' in sort ? oneOf(sort.key, SORT_KEYS, d.sort.key) : d.sort.key, dir: oneOf(sort.dir, ['asc', 'desc'] as const, d.sort.dir) },
    mixFolders: bool(s.mixFolders, d.mixFolders),
    rowHeight: oneOf(s.rowHeight, [24, 28, 36] as const, d.rowHeight),
    view: oneOf(s.view, ['list', 'grid'] as const, d.view),
    treeWidth: width(s.treeWidth, TREE_MIN, TREE_MAX, d.treeWidth),
    treeCollapsed: bool(s.treeCollapsed, d.treeCollapsed),
    colWidths: { size: col('size'), type: col('type'), modified: col('modified'), created: col('created') },
    showCreated: bool(s.showCreated, d.showCreated),
    uploadOverwrite: bool(s.uploadOverwrite, d.uploadOverwrite),
    uploadAsTask: bool(s.uploadAsTask, d.uploadAsTask),
    expanded: Array.isArray(s.expanded) ? s.expanded.filter((p): p is string => typeof p === 'string') : d.expanded,
    readmeCollapsed: bool(s.readmeCollapsed, d.readmeCollapsed),
    offlineTool: typeof s.offlineTool === 'string' ? s.offlineTool : d.offlineTool,
    offlinePolicy: oneOf(s.offlinePolicy, DELETE_POLICIES, d.offlinePolicy),
  }
}

const [prefs, setStore] = createStore<Prefs>(readPrefs(readJSON<unknown>(KEY, null)))
export { prefs }

export function setPref<K extends keyof Prefs>(k: K, v: Prefs[K]): void {
  setStore(k, v as never)
  writeJSON(KEY, JSON.parse(JSON.stringify(prefs)))
}

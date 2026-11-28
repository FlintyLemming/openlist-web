import { createStore } from 'solid-js/store'
import { readJSON, writeJSON } from '~/lib/storage'
import type { SortState } from '~/lib/sort'

export interface Prefs {
  sort: SortState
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
}

const KEY = 'olw.prefs'

export const defaultPrefs = (): Prefs => ({
  sort: { key: 'name', dir: 'asc' },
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
})

const saved = readJSON<Partial<Prefs>>(KEY, {})
const base = defaultPrefs()
const [prefs, setStore] = createStore<Prefs>({
  ...base,
  ...saved,
  sort: { ...base.sort, ...saved.sort },
  colWidths: { ...base.colWidths, ...saved.colWidths },
})
export { prefs }

export function setPref<K extends keyof Prefs>(k: K, v: Prefs[K]): void {
  setStore(k, v as never)
  writeJSON(KEY, JSON.parse(JSON.stringify(prefs)))
}

import type { Obj } from '~/api/types'

export type SortKey = 'name' | 'size' | 'type' | 'modified' | 'created'
export interface SortState {
  key: SortKey | null
  dir: 'asc' | 'desc'
}

/**
 * Returns a sorted copy. With no key the backend order is kept; otherwise
 * folders come first unless `mixFolders` is true, and `dir` affects order
 * within each group (or across all items when mixed).
 */
export function sortObjs<T extends Obj>(
  objs: readonly T[],
  s: SortState,
  locale: string,
  labelOf: (o: T) => string,
  mixFolders = false,
): T[] {
  const out = [...objs]
  const key = s.key
  if (!key) return out
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
  const sign = s.dir === 'asc' ? 1 : -1
  const cmp = (a: T, b: T): number => {
    switch (key) {
      case 'name':
        return collator.compare(a.name, b.name)
      case 'size':
        return a.size - b.size
      case 'type':
        return collator.compare(labelOf(a), labelOf(b))
      case 'modified':
      case 'created':
        return (Date.parse(a[key]) || 0) - (Date.parse(b[key]) || 0)
    }
  }
  return out.sort((a, b) => (!mixFolders && a.is_dir !== b.is_dir ? (a.is_dir ? -1 : 1) : sign * cmp(a, b)))
}

/** Header click cycle: asc -> desc -> unsorted; a different column starts at asc. */
export function nextSort(cur: SortState, clicked: SortKey): SortState {
  if (cur.key !== clicked) return { key: clicked, dir: 'asc' }
  return cur.dir === 'asc' ? { key: clicked, dir: 'desc' } : { key: null, dir: 'asc' }
}

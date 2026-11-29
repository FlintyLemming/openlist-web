import type { Obj } from '~/api/types'
import { joinPath, normalizePath } from './path'

/** Case-insensitive substring match on names; an empty query returns the same array. */
export function filterByName<T extends { name: string }>(objs: readonly T[], q: string): T[] {
  const needle = q.trim().toLowerCase()
  return needle ? objs.filter((o) => o.name.toLowerCase().includes(needle)) : (objs as T[])
}

/** Small content hash (FNV-1a), enough to tell whether the announcement changed. */
export function announcementKey(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(36) + ':' + text.length
}

/** Search results carry server paths; the page works with paths below the user's base path. */
export function stripBase(p: string, base: string): string {
  const b = normalizePath(base)
  const path = normalizePath(p)
  if (b === '/') return path
  if (path === b) return '/'
  return path.startsWith(b + '/') ? path.slice(b.length) : path
}

export interface SearchNode {
  name: string
  size: number
  is_dir: boolean
  type: number
  parent: string
}

/**
 * A search hit as a list item. Its `name` is the path below the searched folder (`sub/x.mkv`): unique across the
 * results, and `joinPath(searched folder, name)` is its real path, so selection and actions keep working.
 */
export function resultObj(n: SearchNode, base: string, searched: string): Obj {
  const full = joinPath(stripBase(n.parent, base), n.name)
  const root = normalizePath(searched)
  const prefix = root === '/' ? '/' : root + '/'
  return {
    name: full.startsWith(prefix) ? full.slice(prefix.length) : full,
    size: n.size,
    is_dir: n.is_dir,
    type: n.type,
    modified: '',
    created: '',
    sign: '',
    thumb: '',
  }
}

import { createEffect, createMemo, createRoot, createSignal, on, type Accessor } from 'solid-js'
import type { Obj } from '~/api/types'
import { locale, t, type DictKey } from '~/i18n'
import { typeLabel } from '~/lib/filetype'
import { normalizePath } from '~/lib/path'
import { filterByName } from '~/lib/search'
import { emptySel, reduceSel, type Sel, type SelAction } from '~/lib/selection'
import { sortObjs } from '~/lib/sort'
import { dir } from './files'
import { prefs } from './prefs'
import { filterText, search } from './search'
import { onAccountReset } from './session'

const [sel, setSel] = createSignal<Sel>(emptySel)
export { sel }

let pick: { path: string; name: string } | null = null
let picked: ((name: string) => void) | null = null

/** When the next listing of `path` arrives, select `name` instead of clearing (the folder we came up from). */
export function selectOnOpen(path: string, name: string): void {
  pick = { path: normalizePath(path), name }
}

/** `fn` scrolls an item chosen by `selectOnOpen` into view once it is selected (a renamed or new item); returns the undo. */
export function onPicked(fn: (name: string) => void): () => void {
  picked = fn
  return () => {
    if (picked === fn) picked = null
  }
}

const label = (o: Obj) => typeLabel(o, (k) => t(k as DictKey))

const derived = createRoot(() => {
  // Sorted once per listing / sort / language change; selection changes never re-sort.
  const sorted = createMemo<Obj[]>(() => {
    const d = dir.data()
    return d ? sortObjs(d.objs, prefs.sort, locale(), label, prefs.mixFolders) : []
  })
  // Search hits (server order) replace the folder listing; otherwise the box filters the sorted listing.
  const objs = createMemo<Obj[]>(() => (search.query() ? search.objs() : filterByName(sorted(), filterText())))
  const order = createMemo(() => objs().map((o) => o.name))
  const index = createMemo(() => new Map(order().map((n, i) => [n, i])))
  // O(selected), in display order.
  const selected = createMemo<Obj[]>(() => {
    const at: number[] = []
    for (const n of sel().selected) {
      const i = index().get(n)
      if (i !== undefined) at.push(i)
    }
    return at.sort((a, b) => a - b).map((i) => objs()[i]!)
  })

  // A new folder clears the selection; a refresh or appended page keeps what is still there.
  let shown: string | null = null
  let before: string[] = []
  createEffect(
    on(dir.data, (d) => {
      if (!d) return // keep the selection while a refresh is loading
      const want = pick?.path === d.path ? pick.name : null
      pick = null
      if (want !== null && index().has(want)) {
        setSel(reduceSel(emptySel, { t: 'click', name: want }, order()))
        picked?.(want)
      } else if (d.path !== shown) setSel(emptySel)
      else setSel((s) => reduceSel(s, { t: 'prune', prev: before }, order()))
      shown = d.path
      before = order()
    }),
  )
  // Names that are no longer listed (filter typed, search started or left) drop out of the selection.
  const prune = () => setSel((s) => reduceSel(s, { t: 'prune' }, order()))
  createEffect(on(filterText, prune, { defer: true }))
  createEffect(on(search.query, prune, { defer: true }))
  return { objs, order, index, selected }
})

/** The current listing in display order (sorted and name-filtered, or the search hits). */
export const visibleObjs: Accessor<Obj[]> = derived.objs
/** Names of `visibleObjs`, the order every selection action works against. */
export const visibleOrder: Accessor<string[]> = derived.order
export const selectedObjs: Accessor<Obj[]> = derived.selected

export function dispatchSel(a: SelAction): void {
  setSel((s) => reduceSel(s, a, visibleOrder()))
}

onAccountReset(() => {
  pick = null
  setSel(emptySel)
})

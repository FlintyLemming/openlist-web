import { createSignal } from 'solid-js'
import { fsSearch } from '~/api/fs'
import type { Obj } from '~/api/types'
import { t } from '~/i18n'
import { resultObj } from '~/lib/search'
import { toast } from '~/ui/Toast'
import { storedPasswordFor } from './files'
import { me, onAccountReset } from './session'

export const SEARCH_PAGE = 100

/** What the search box holds while it filters the open folder (no request). */
export const [filterText, setFilterText] = createSignal('')

export type SearchStatus = { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string }

/** Index search under one folder: 100 hits per page, newest query wins. */
export function createSearchStore(deps: { search: typeof fsSearch; password: (path: string) => string; base: () => string }) {
  const [query, setQuery] = createSignal<{ parent: string; keywords: string } | null>(null)
  const [objs, setObjs] = createSignal<Obj[]>([])
  const [status, setStatus] = createSignal<SearchStatus>({ kind: 'loading' })
  const [hasMore, setHasMore] = createSignal(false)
  const [total, setTotal] = createSignal(0)
  let ctrl: AbortController | null = null
  let page = 0
  let busy = false

  async function fetchPage(next: number): Promise<void> {
    const q = query()
    if (!q) return
    ctrl?.abort()
    const mine = (ctrl = new AbortController())
    busy = true
    const resp = await deps.search(
      { parent: q.parent, keywords: q.keywords, page: next, perPage: SEARCH_PAGE, password: deps.password(q.parent) },
      mine.signal,
    )
    if (ctrl !== mine || resp.code === -1) return // superseded or stopped
    busy = false
    if (resp.code !== 200) {
      if (next === 1) setStatus({ kind: 'error', message: resp.message })
      else toast.error(`${t('files.load_failed')}: ${resp.message}`, { label: t('common.retry'), onClick: () => void loadMore() })
      return
    }
    const content = resp.data.content ?? []
    const base = deps.base()
    page = next
    setObjs((prev) => (next === 1 ? [] : prev).concat(content.map((n) => resultObj(n, base, q.parent))))
    setTotal(resp.data.total)
    setHasMore(content.length > 0 && next * SEARCH_PAGE < resp.data.total)
    setStatus({ kind: 'ready' })
  }

  function start(parent: string, keywords: string): Promise<void> {
    setQuery({ parent, keywords })
    setObjs([])
    setHasMore(false)
    setTotal(0)
    setStatus({ kind: 'loading' })
    page = 0
    return fetchPage(1)
  }

  function stop(): void {
    ctrl?.abort()
    ctrl = null
    busy = false
    setQuery(null)
    setObjs([])
    setHasMore(false)
  }

  async function loadMore(): Promise<void> {
    if (!hasMore() || busy || status().kind !== 'ready') return
    await fetchPage(page + 1)
  }

  const retry = () => (query() ? start(query()!.parent, query()!.keywords) : Promise.resolve())

  return { query, objs, status, hasMore, total, start, stop, loadMore, retry }
}

export const search = createSearchStore({
  search: (o, signal) => fsSearch(o, signal),
  password: storedPasswordFor,
  base: () => me()?.base_path ?? '/',
})

onAccountReset(() => {
  search.stop()
  setFilterText('')
})

import { createSignal, untrack } from 'solid-js'
import { fsList } from '~/api/fs'
import type { Obj } from '~/api/types'
import { isHidden, parseHideRules } from '~/lib/hide'
import { joinPath, normalizePath } from '~/lib/path'
import { readJSON, removeKey, writeJSON } from '~/lib/storage'
import { t } from '~/i18n'
import { toast } from '~/ui/Toast'
import { warnNotKept } from './kept'
import { accountOf, me, onAccountKnown, onAccountReset, setting, settingNum } from './session'

export type DirState =
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'need-password' }
  | { kind: 'no-storage' }
  | { kind: 'error'; message: string; code: number }

export interface DirData {
  path: string
  /** After `hide_files` rules. */
  objs: Obj[]
  /** The unfiltered listing. */
  allObjs: Obj[]
  total: number
  readme: string
  header: string
  write: boolean
  provider: string
  page: number
  hasMore: boolean
}

const PWD_KEY = 'olw.pwd'
const CACHE_SIZE = 20

const [pwdVersion, setPwdVersion] = createSignal(0)
/** Bumps whenever the password table changes, so views that failed can retry. */
export { pwdVersion }

/**
 * The folder passwords given in this tab, with the account they were given to (`accountOf`; the guest is one too). The
 * table survives a reload, and another tab may have signed someone else in meanwhile: only its owner ever reads it.
 */
type PwdTable = { owner: string; map: Record<string, string> }

/** The table when the browser will not keep it in sessionStorage (site data blocked): it lasts until a reload. */
let memPwds: PwdTable | null = null
/** The table, or null when there is none (or an entry without an owner, from before tables had one). */
function readTable(): PwdTable | null {
  const v = memPwds ?? readJSON<Partial<PwdTable>>(PWD_KEY, {}, 'session')
  const m = v.map
  return typeof v.owner === 'string' && typeof m === 'object' && m !== null && !Array.isArray(m) ? { owner: v.owner, map: m } : null
}
/** Who is signed in, for the table; untracked, so that reading a password adds no dependency to an effect. */
const owner = () => untrack(() => accountOf(me()))
/** The passwords of the account signed in now: another account's are never handed out, so never sent. */
function readPwds(): Record<string, string> {
  const tb = readTable()
  return tb && tb.owner === owner() ? tb.map : {}
}

export function setStoredPassword(path: string, pwd: string): void {
  const m = { ...readPwds() } // another account's table is replaced, not added to
  const p = normalizePath(path)
  if (pwd) m[p] = pwd
  else delete m[p]
  const tb: PwdTable = { owner: owner(), map: m }
  if (writeJSON(PWD_KEY, tb, 'session')) memPwds = null
  else {
    memPwds = tb
    if (pwd) warnNotKept()
  }
  setPwdVersion((v) => v + 1)
}

/** Forgets every folder password of this tab. */
export function clearStoredPasswords(): void {
  memPwds = null
  removeKey(PWD_KEY, 'session')
  setPwdVersion((v) => v + 1)
}

/** Password of the nearest ancestor-or-self that has one, or ''. */
export function passwordFor(path: string, map: Record<string, string>): string {
  let p = normalizePath(path)
  for (;;) {
    if (map[p]) return map[p]!
    if (p === '/') return ''
    p = p.slice(0, p.lastIndexOf('/')) || '/'
  }
}

const isNoStorage = (msg: string) => /please add a storage|storage not found/i.test(msg)
const isPasswordError = (code: number, msg: string) => code === 403 && /password/i.test(msg)

export function createDirStore(deps: { list: typeof fsList; hideRules: () => RegExp[]; pageSize: () => number }) {
  const [state, setState] = createSignal<DirState>({ kind: 'loading' })
  const [data, setData] = createSignal<DirData | null>(null)
  const cache = new Map<string, DirData>()
  let ctrl: AbortController | null = null
  let seq = 0
  let cur = { path: '/', page: 1 }
  /** Token of the load-more in flight; only its owner may clear it. */
  let moreToken: object | null = null

  const keyOf = (path: string, page: number) => (page > 1 ? `${path}#${page}` : path)
  const cacheGet = (k: string) => {
    const v = cache.get(k)
    if (v) {
      cache.delete(k)
      cache.set(k, v)
    }
    return v
  }
  const cacheSet = (k: string, v: DirData) => {
    cache.delete(k)
    cache.set(k, v)
    if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!)
  }

  const filter = (path: string, all: Obj[]) => {
    const rules = deps.hideRules()
    return rules.length ? all.filter((o) => !isHidden(joinPath(path, o.name), rules)) : all
  }

  const build = (path: string, page: number, all: Obj[], r: { total: number; readme: string; header: string; write: boolean; provider: string }): DirData => {
    const size = deps.pageSize()
    return {
      path, page, allObjs: all, objs: filter(path, all), total: r.total, readme: r.readme, header: r.header,
      write: r.write, provider: r.provider, hasMore: size > 0 && page * size < r.total,
    }
  }

  /** `silent` keeps whatever is on screen if the request fails; `span` > 1 re-fetches pages 1..span as one (load-more mode). */
  async function load(path: string, page: number, refresh: boolean, o: { silent?: boolean; span?: number } = {}): Promise<void> {
    const span = o.span ?? 1
    ctrl?.abort()
    const mine = new AbortController()
    ctrl = mine
    const id = ++seq
    const pwd = passwordFor(path, readPwds())
    const merged = span > 1 && deps.pageSize() > 0
    const resp = await deps.list(
      merged
        ? { path, password: pwd, page: 1, perPage: deps.pageSize() * span, refresh }
        : { path, password: pwd, page, perPage: deps.pageSize(), refresh },
      mine.signal,
    )
    if (id !== seq || resp.code === -1) return
    if (resp.code === 200) {
      const all = resp.data.content ?? []
      const shown = merged ? span : page
      const d = build(path, shown, all, resp.data)
      cacheSet(keyOf(path, merged ? 1 : page), d)
      setData(d)
      setState({ kind: 'ready' })
      return
    }
    const hadView = untrackedReady()
    if (o.silent && hadView) {
      toast.error(`${t('files.load_failed')}: ${resp.message}`) // the old listing stays
      return
    }
    if (resp.code === 0 && hadView) return // keep showing the cached listing when offline
    cache.delete(keyOf(path, page))
    if (isPasswordError(resp.code, resp.message)) {
      if (pwd) setStoredPassword(path, '')
      setData(null)
      setState({ kind: 'need-password' })
    } else if (path === '/' && isNoStorage(resp.message)) {
      setData(null)
      setState({ kind: 'no-storage' })
    } else {
      setData(null)
      setState({ kind: 'error', message: resp.message, code: resp.code })
    }
  }
  const untrackedReady = () => state().kind === 'ready' && data() !== null

  /**
   * `silent`: re-list the folder already on screen without unmounting it (state stays ready, data is swapped when the
   * answer arrives). `span`: with silent, the number of pages shown so far in load-more mode.
   */
  async function open(path: string, o: { page?: number; refresh?: boolean; silent?: boolean; span?: number } = {}): Promise<void> {
    const p = normalizePath(path)
    const page = o.page ?? 1
    cur = { path: p, page }
    moreToken = null // a load-more for the old listing must not block the new one
    if (o.silent && data()?.path === p && state().kind === 'ready') {
      await load(p, page, o.refresh ?? true, { silent: true, span: o.span })
      return
    }
    const cached = o.refresh ? undefined : cacheGet(keyOf(p, page))
    if (cached) {
      setData(cached)
      setState({ kind: 'ready' })
    } else {
      setData(null)
      setState({ kind: 'loading' })
    }
    await load(p, page, o.refresh ?? false)
  }

  async function loadMore(): Promise<void> {
    const d = data()
    if (!d || !d.hasMore || moreToken) return
    const mine = {}
    moreToken = mine
    const id = seq
    const next = d.page + 1
    try {
      const resp = await deps.list({ path: d.path, password: passwordFor(d.path, readPwds()), page: next, perPage: deps.pageSize() })
      if (id !== seq || cur.path !== d.path) return
      if (resp.code !== 200) {
        if (resp.code !== -1) toast.error(`${t('files.load_failed')}: ${resp.message}`, { label: t('common.retry'), onClick: () => void loadMore() })
        return
      }
      const all = [...d.allObjs, ...(resp.data.content ?? [])]
      const nd = build(d.path, next, all, resp.data)
      cacheSet(keyOf(d.path, 1), nd)
      moreToken = null // done: whatever reacts to this page (auto load more) may ask for the next one
      setData(nd)
    } finally {
      // Cleared on every exit, but only by its owner: a stale request must not unblock a newer one.
      if (moreToken === mine) moreToken = null
    }
  }

  const retry = () => open(cur.path, { page: cur.page, refresh: true })

  async function submitPassword(pwd: string): Promise<void> {
    setStoredPassword(cur.path, pwd)
    // Stay in need-password while the retry runs so the prompt can report a rejected password.
    await load(cur.path, cur.page, false)
  }

  function invalidate(...paths: string[]): void {
    for (const raw of paths) {
      const p = normalizePath(raw)
      for (const k of [...cache.keys()]) if (k === p || k.startsWith(p + '#')) cache.delete(k)
    }
  }

  /** Like `invalidate`, for each folder and everything beneath it (`/a/X` and `/a/X/sub`, not `/a/Xy`). */
  function invalidateTree(...paths: string[]): void {
    for (const raw of paths) {
      const p = normalizePath(raw)
      const under = p === '/' ? '/' : p + '/'
      for (const k of [...cache.keys()]) if (k === p || k.startsWith(p + '#') || k.startsWith(under)) cache.delete(k)
    }
  }

  /** Storage usage of a first-level storage, known only when the root listing was loaded. */
  const mountDetails = (path: string): Obj['mount_details'] => {
    const first = normalizePath(path).split('/')[1]
    return first ? cache.get('/')?.allObjs.find((o) => o.name === first)?.mount_details : undefined
  }

  /** Forgets every listing (another account signed in): requests in flight are dropped, the next open starts afresh. */
  function reset(): void {
    ctrl?.abort()
    ctrl = null
    seq++
    moreToken = null
    cache.clear()
    cur = { path: '/', page: 1 }
    setData(null)
    setState({ kind: 'loading' })
  }

  return { state, data, open, loadMore, retry, submitPassword, invalidate, invalidateTree, mountDetails, reset }
}

export const dir = createDirStore({
  list: fsList,
  // UI-only hiding for every user (spec 8.6); the backend enforces its own per-user rules.
  hideRules: () => parseHideRules(setting('hide_files')),
  pageSize: () => (setting('pagination_type') === 'all' ? 0 : settingNum('default_page_size', 30)),
})

onAccountReset(() => {
  clearStoredPasswords()
  dir.reset()
})
// A reload after another tab signed in someone else (or the guest), and a sign-in taken over from another tab: the
// table goes unless it is the account's that boot found.
onAccountKnown((who) => {
  const tb = readTable()
  if (!tb) removeKey(PWD_KEY, 'session') // none, or an entry without an owner
  else if (tb.owner !== who) clearStoredPasswords()
})

/** Password to send for `path`, from this session's password table. */
export const storedPasswordFor = (path: string): string => passwordFor(path, readPwds())

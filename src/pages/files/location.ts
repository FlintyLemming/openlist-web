import { createEffect, createSignal, on, untrack, type Accessor } from 'solid-js'
import type { Resp } from '~/api/http'
import type { FsGetData } from '~/api/types'
import { basename, dirname, isAncestor } from '~/lib/path'
import type { Sel, SelAction } from '~/lib/selection'
import type { DirData } from '~/state/files'
import { loc, navigate } from '~/state/router'
import { t } from '~/i18n'

/** What the file page shows for the address: a folder's listing and, over it, the viewer for one of its files. */
export interface Place {
  /** null until the first address is resolved. */
  folder: string | null
  file: string | null
  /** The `/fs/get` answer for `file`, when resolving the address already fetched it. */
  data?: FsGetData
  /** The look-up failed (no connection, a server error): the address is not known to be a folder or a file yet. */
  error?: string
}

type Kind = 'dir' | 'file'
/** Leaving the file is allowed when this returns (or resolves to) true; the viewer asks about unsaved edits. */
export type LeaveGuard = () => boolean | Promise<boolean>

/**
 * The folder the file page shows for its address (the file page publishes its place here): folder-level actions act in
 * it. null while a file address is still being resolved, when there is no folder to act in yet.
 */
export const [pageFolder, setPageFolder] = createSignal<string | null>(null)

/** `history.state` of a viewer entry pushed on top of its folder's entry: closing can go back to it. */
const MARK = 'olwViewerOf'
const isPasswordError = (r: Resp<unknown>) => r.code === 403 && /password/i.test(r.message)
/** No answer about the path itself: it may be a file, and listing it as a folder would hide that until a reload. */
const isUnreachable = (r: Resp<unknown>) => r.code === 0 || r.code >= 500

/**
 * Maps the address to a folder and a file (spec §9.1). A path the page already knows (the root, an ancestor, an item
 * of the listed folder, or one announced with `expect`) resolves at once; anything else asks `/fs/get`. A file shows
 * its folder's listing with the viewer on top; opening and closing the viewer keeps that listing mounted.
 */
export function createFileLocation(deps: {
  listing: Accessor<DirData | null>
  get: (path: string, password: string, signal: AbortSignal) => Promise<Resp<FsGetData>>
  password: (path: string) => string
  setPassword: (path: string, pwd: string) => void
}) {
  const [place, setPlace] = createSignal<Place>({ folder: null, file: null })
  let hint: { path: string; kind: Kind } | null = null
  let guard: LeaveGuard | null = null
  let seq = 0
  let ctrl: AbortController | null = null
  /** A protected address waiting for its folder's listing (and password) before asking again. */
  let pending: string | null = null
  /** A close is waiting for the browser to go back: closing again must not go back a second step. */
  let closing = false

  /** Pagination mode keeps its page while a file is open, so the listing underneath stays put. */
  const keep = () => {
    const page = loc().query.get('page')
    return page ? { page } : undefined
  }

  /**
   * `pwd`: a `?pwd=` from the address (old links) that a look-up has just accepted; a refused one is never kept. It
   * belongs to a folder: the address itself, or the file's folder.
   */
  function settle(p: string, kind: Kind, data?: FsGetData, pwd?: string | null): void {
    if (pwd) deps.setPassword(kind === 'dir' ? p : dirname(p), pwd)
    if (kind === 'dir') return void setPlace({ folder: p, file: null })
    setPlace(data ? { folder: dirname(p), file: p, data } : { folder: dirname(p), file: p })
  }

  function known(p: string, cur: Place, told: Kind | null): Kind | null {
    if (p === '/' || (cur.folder !== null && (p === cur.folder || isAncestor(p, cur.folder)))) return 'dir'
    if (told) return told
    const d = deps.listing()
    const o = d && d.path === dirname(p) ? d.allObjs.find((x) => x.name === basename(p)) : undefined
    return o ? (o.is_dir ? 'dir' : 'file') : null
  }

  /**
   * Asks `/fs/get` what `p` is. The first try sends the address's `?pwd=` if it has one (`given`), which is kept only if
   * that try succeeds. A refused one is an outdated link: a different password the session already has for the path is
   * tried before anything else. The retry after the folder's password prompt (`given` null) sends what the session has,
   * so the prompt's answer wins.
   */
  async function ask(p: string, id: number, given: string | null): Promise<void> {
    const mine = (ctrl = new AbortController()) // a newer address aborts every look-up below
    const look = (path: string, pwd: string) => deps.get(path, pwd, mine.signal)
    const saved = deps.password(p)
    let r = await look(p, given || saved)
    if (id !== seq || r.code === -1) return
    let accepted = given || null
    if (given && saved && saved !== given && isPasswordError(r)) {
      r = await look(p, saved)
      if (id !== seq || r.code === -1) return
      accepted = null
    }
    if (r.code === 200) return settle(p, r.data.is_dir ? 'dir' : 'file', r.data.is_dir ? undefined : r.data, accepted)
    const up = dirname(p)
    if (given !== null && isPasswordError(r) && deps.listing()?.path !== up) {
      // Whose password is it? If the folder holding it wants one (a file in a protected folder), list that folder,
      // which asks for it, then ask again. If that folder opens without one, the address is the protected folder.
      const u = await look(up, deps.password(up))
      if (id !== seq || u.code === -1) return
      if (isPasswordError(u)) {
        pending = p
        return void setPlace({ folder: up, file: null })
      }
      if (isUnreachable(u)) return void setPlace({ folder: null, file: null, error: u.message || t('ops.failed') })
    }
    // Retried from the page (`retry`); OpenList also answers a path that does not exist with a 500, reported the same way.
    if (isUnreachable(r)) return void setPlace({ folder: null, file: null, error: r.message || t('ops.failed') })
    settle(p, 'dir') // a protected folder: the listing asks for the password
  }

  async function arrive(p: string): Promise<void> {
    const id = ++seq
    ctrl?.abort()
    ctrl = null
    pending = null
    closing = false
    const told = hint?.path === p ? hint.kind : null
    hint = null
    const cur = untrack(place)
    if (p === cur.file) return // still the file on screen (put back after a refused leave)
    if (cur.file && guard) {
      const ok = guard()
      if (ok !== true && !(await ok)) {
        // Unsaved edits and the user chose to stay: put the file back in the address. Sent back to its folder's own
        // entry (the browser's back button; not its search results), the file's new entry sits right above it again.
        if (id === seq) {
          const onFolder = p === cur.folder && !loc().query.has('q')
          navigate(cur.file, { query: keep() })
          if (onFolder) history.replaceState({ [MARK]: cur.folder }, '')
        }
        return
      }
      if (id !== seq) return
    }
    const pwd = loc().query.get('pwd') ?? ''
    const kind = known(p, cur, told)
    // A known path settles at once, unless its address carries a ?pwd=: that is kept only once a look-up accepts it.
    if (kind && !pwd) return settle(p, kind)
    await ask(p, id, pwd)
  }

  createEffect(on(() => loc().path, (p) => void arrive(p)))
  createEffect(
    on(deps.listing, (d) => {
      if (!pending || !d || d.path !== dirname(pending)) return
      const p = pending
      pending = null
      void ask(p, seq, null)
    }),
  )

  return {
    place,
    /** The next visit to `path` is a `kind` (the page knows it, e.g. a tree node): no need to ask the server. */
    expect(path: string, kind: Kind): void {
      hint = { path, kind }
    },
    /** Shows `path` in the viewer as a new history entry; `fromFolder` when that entry sits right above its folder's. */
    openFile(path: string, o: { fromFolder: boolean }): void {
      if (untrack(place).file === path) return // already on screen (a double Enter)
      hint = { path, kind: 'file' }
      navigate(path, { query: keep() })
      if (o.fromFolder) history.replaceState({ [MARK]: dirname(path) }, '')
    },
    /**
     * Shows a neighbour in place of the current file (←/→), keeping the way back to the folder. `page`: the neighbour is
     * on that page of a paginated folder; the entry below is another page's then, so closing replaces the address.
     */
    switchFile(path: string, page?: number): void {
      hint = { path, kind: 'file' }
      const st: unknown = page === undefined ? history.state : null
      navigate(path, { replace: true, query: page === undefined ? keep() : { page: page > 1 ? String(page) : undefined } })
      history.replaceState(st, '')
    },
    /** Back to the folder: a history step when the folder's entry is right below, otherwise the address is replaced. */
    closeFile(): void {
      const { folder, file } = untrack(place)
      if (!file || folder === null || closing) return
      if ((history.state as Record<string, unknown> | null)?.[MARK] === folder) {
        closing = true
        history.back()
      } else navigate(folder, { replace: true, query: keep() })
    },
    setGuard(fn: LeaveGuard | null): void {
      guard = fn
    },
    /** Asks about the address again (after a failed look-up: 重试, 刷新). */
    retry(): void {
      if (untrack(place).error) setPlace({ folder: null, file: null })
      void arrive(untrack(loc).path)
    },
  }
}

export type FileLocation = ReturnType<typeof createFileLocation>

/**
 * The selection change once the viewer closes on `name` (spec §9.1): the cursor lands on the file shown last. When it
 * is already there (the file opened was not left), the selection stays as it was; otherwise that file is selected.
 */
export function afterViewer(s: Sel, name: string): SelAction | null {
  return s.cursor === name ? null : { t: 'click', name }
}

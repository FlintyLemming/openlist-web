import { createEffect, createMemo, createRenderEffect, createSignal, Match, on, onCleanup, Show, Switch } from 'solid-js'
import { fsGet } from '~/api/fs'
import type { Obj } from '~/api/types'
import { appConfig } from '~/config'
import { t } from '~/i18n'
import { basename, dirname, joinPath } from '~/lib/path'
import { dir, setStoredPassword, storedPasswordFor, type DirData } from '~/state/files'
import { prefs } from '~/state/prefs'
import { search, setFilterText } from '~/state/search'
import { hrefFor, loc, navigate } from '~/state/router'
import { dispatchSel, onPicked, sel, selectedObjs, selectOnOpen, visibleObjs, visibleOrder } from '~/state/selection'
import { can, Perm, setting, settingNum } from '~/state/session'
import { Button } from '~/ui/Button'
import { openMenu, openSheet } from '~/ui/Menu'
import { InfoBar, Spinner } from '~/ui/Feedback'
import { setFocusHome } from '~/ui/focus'
import { AddressBar } from './AddressBar'
import { Announcement } from './Announcement'
import { EmptyState } from './EmptyState'
import { FileGrid } from './FileGrid'
import { FileTable } from './FileTable'
import { runAction, type ActionId } from './actions'
import { shouldHandlePageSelectAll } from './keyboard'
import { createListKeys } from './listKeys'
import { refreshDirs } from './ops'
import { buildCtx, contextMenu } from './menus'
import { PasswordPrompt } from './PasswordPrompt'
import { afterViewer, createFileLocation, setPageFolder } from './location'
import { HeaderBlock, ReadmeBlock } from './ReadmePanel'
import { SearchBox } from './SearchBox'
import { SearchResults } from './SearchResults'
import { SelectBar } from './SelectBar'
import { StatusBar } from './StatusBar'
import { Toolbar } from './Toolbar'
import { isTouchContextMenu, setTouchSelecting, touchSelecting } from './touch'
import { TreePane } from './TreePane'
import { DropZone } from './upload/DropZone'
import type { FileViewApi, FileViewProps } from './view'
import { ViewerLayer } from './ViewerLayer'

export function FilePage() {
  // The address is a folder, or a file shown in the viewer over its folder's listing (spec §9.1).
  const fl = createFileLocation({ listing: dir.data, get: fsGet, password: storedPasswordFor, setPassword: setStoredPassword })
  const folder = createMemo(() => fl.place().folder)
  const viewerPath = createMemo(() => fl.place().file)
  createRenderEffect(() => setPageFolder(folder())) // folder-level actions act there (see buildCtx)
  /** The folder on screen; the address itself while the first one is being resolved. */
  const path = () => folder() ?? loc().path
  const mode = () => setting('pagination_type') || 'all'
  const page = createMemo(() => (mode() === 'pagination' ? Math.max(1, Math.floor(Number(loc().query.get('page'))) || 1) : 1))
  const q = createMemo(() => loc().query.get('q') ?? '')
  const searching = () => !!q()
  const [drawer, setDrawer] = createSignal(false) // the folder tree on a phone

  // Opening and closing the viewer leaves the folder alone: the listing, its filter and scroll position stay.
  createEffect(on([folder, page], ([f, pg]) => f !== null && void dir.open(f, { page: pg })))
  // A new folder starts unfiltered and out of touch multi-select (its first selection, the folder just left, is not one);
  // keywords in the address run an index search below it.
  createEffect(
    on(folder, () => {
      setFilterText('')
      setTouchSelecting(false)
    }),
  )
  createEffect(on([folder, q], ([f, kw]) => (kw && f !== null ? void search.start(f, kw) : search.stop())))

  let view: FileViewApi | undefined
  let main!: HTMLElement
  onCleanup(onPicked((name) => view?.reveal(name))) // a renamed or new item, once selected
  // A dialog whose opener cannot take focus back (a toolbar menu clicked with the mouse) hands it to the list, not the page.
  onCleanup(setFocusHome(() => (viewerPath() ? null : main?.querySelector<HTMLElement>('.ft, .fg'))))
  // Entering or leaving a folder from the list keeps focus (and keyboard mode) in the remounted list.
  let refocus: { keyboard: boolean } | null = null
  const go = (to: string) => {
    const list = document.activeElement?.closest('.ft, .fg')
    refocus = list ? { keyboard: list.classList.contains('kbd') } : null
    fl.expect(to, 'dir')
    navigate(to)
  }
  /** The file open in the viewer's editor (a file just created). */
  const [editing, setEditing] = createSignal<string | null>(null)
  let closedByKey = false
  const open = (o: Obj, how: { edit?: boolean; dir?: string } = {}) => {
    const f = folder()
    if (f === null || (how.dir !== undefined && how.dir !== f)) return // the page has moved on
    const full = joinPath(f, o.name)
    if (o.is_dir) return go(full)
    // A search hit opens in its own folder with the viewer on top (spec §8.7); closing lands on it in that folder.
    if (searching() && dirname(full) !== f) selectOnOpen(dirname(full), basename(full))
    setEditing(how.edit ? full : null)
    fl.openFile(full, { fromFolder: !searching() })
  }
  // Back from the viewer: the cursor lands on the file last shown, scrolled into view (spec §9.1).
  const landOn = (shown: string) => {
    fl.setGuard(null)
    setEditing(null)
    const name = basename(shown)
    if (dirname(shown) === folder() && visibleOrder().includes(name)) {
      const a = afterViewer(sel(), name)
      if (a) dispatchSel(a)
      view?.reveal(name)
      view?.focus(closedByKey)
    }
    closedByKey = false
  }
  createEffect(on(viewerPath, (now, prev) => !now && prev && landOn(prev), { defer: true }))
  const up = () => {
    const p = path()
    if (p === '/') return
    selectOnOpen(dirname(p), basename(p))
    go(dirname(p))
  }
  // Paste goes to the folder on screen, whatever is selected.
  const act = (id: ActionId) => void runAction(id, buildCtx(open, id === 'paste' ? 'blank' : undefined))
  const onKeyDown = createListKeys({ view: () => view, open, up, act })
  const onPageKeyDown = (e: KeyboardEvent) => {
    if (!shouldHandlePageSelectAll(e) || viewerPath()) return
    const ready = searching() ? search.status().kind === 'ready' : !fl.place().error && dir.state().kind === 'ready'
    if (!ready || visibleObjs().length === 0) return
    e.preventDefault()
    dispatchSel({ t: 'all' })
    view?.focus()
  }
  window.addEventListener('keydown', onPageKeyDown)
  onCleanup(() => window.removeEventListener('keydown', onPageKeyDown))
  // `at`: asked from the keyboard (the Menu key, Shift+F10), for the selection: it stays, and the menu starts on its first item.
  const onContextMenu = (e: MouseEvent, o: Obj | null, at?: { x: number; y: number }) => {
    if (o) {
      if (!sel().selected.has(o.name)) dispatchSel({ t: 'click', name: o.name })
    } else dispatchSel({ t: 'clear' })
    const items = contextMenu(buildCtx(open))
    // A touch long press on the blank area gets the bottom sheet, as touch menus do (spec §8.4).
    if (items.length && !at && isTouchContextMenu(e)) openSheet(items)
    else if (items.length) openMenu(at ?? { x: e.clientX, y: e.clientY }, items, { keyboard: !!at })
  }

  // Auto load more: each fresh report that the list end is in view asks for one more page.
  const [near, setNear] = createSignal(false)
  createEffect(
    on(near, (n) => {
      if (!n) return
      if (searching()) void search.loadMore()
      else if (mode() === 'auto_load_more' && dir.data()?.hasMore) void dir.loadMore()
    }),
  )

  const viewProps: FileViewProps = {
    get objs() {
      return visibleObjs()
    },
    get sel() {
      return sel()
    },
    get onNearEnd() {
      return searching() || mode() === 'auto_load_more' ? setNear : undefined
    },
    get where() {
      return searching() ? { of: (o: Obj) => dirname(joinPath(path(), o.name)), go } : undefined
    },
    // Non-keyed Show: the blocks stay mounted while pages append or the listing refreshes.
    get before() {
      return <Show when={!searching() && dir.data()}>{(d) => <HeaderBlock d={d()} />}</Show>
    },
    get after() {
      return (
        <Show when={!searching() && dir.data()}>
          {(d) => (
            <>
              <Show when={mode() === 'load_more' && d().hasMore}>
                <div class="fp-more">
                  <Button onMouseDown={(e) => e.preventDefault()} onClick={() => void dir.loadMore()}>
                    {t('files.load_more')}
                  </Button>
                </div>
              </Show>
              <ReadmeBlock d={d()} />
            </>
          )}
        </Show>
      )
    },
    dispatch: dispatchSel,
    hrefOf: (o) => hrefFor(appConfig.basePath, joinPath(path(), o.name)),
    onOpen: open,
    onContextMenu,
    onKeyDown,
    ref: (api) => {
      view = api
      if (refocus) api.focus(refocus.keyboard)
      refocus = null
    },
  }

  const loaded = () => {
    const d = dir.data()
    const partial = searching() ? search.hasMore() : !!(d?.hasMore || (mode() === 'pagination' && d && d.total > d.allObjs.length))
    return partial ? visibleObjs().length : undefined
  }
  const count = () => {
    if (searching()) return search.hasMore() ? search.total() : visibleObjs().length
    const d = dir.data()
    return !d ? 0 : d.hasMore || mode() === 'pagination' ? d.total : visibleObjs().length
  }
  // Pagination: a page past the end (the last page emptied, an old ?page= link) moves to the last page, not "empty".
  const pastEnd = (d: DirData) => mode() === 'pagination' && d.allObjs.length === 0 && d.total > 0
  createEffect(
    on(dir.data, (d) => {
      if (!d || !pastEnd(d) || d.path !== folder() || viewerPath()) return
      const last = Math.ceil(d.total / settingNum('default_page_size', 30))
      if (d.page > last) navigate(d.path, { replace: true, query: { page: last > 1 ? String(last) : undefined } })
    }),
  )
  // 刷新 in the address row: the menu's soft refresh; a fresh look-up while the address is unresolved or failed.
  const refresh = () => {
    if (folder() === null) return fl.retry()
    if (dir.state().kind === 'ready' && dir.data()?.path === folder()) return void refreshDirs([folder()!])
    void dir.open(path(), { page: page(), refresh: true })
  }
  const failCard = (message: string, retry: () => void) => (
    <div class="fp-center fp-fail">
      <InfoBar role="alert">{message}</InfoBar>
      <Button variant="primary" onClick={retry}>{t('common.retry')}</Button>
    </div>
  )

  const pager = () => {
    const d = dir.data()
    if (searching() || mode() !== 'pagination' || !d) return undefined
    const pages = Math.max(1, Math.ceil(d.total / settingNum('default_page_size', 30)))
    return { page: page(), pages, go: (p: number) => navigate(path(), { query: { page: p > 1 ? String(p) : undefined } }) }
  }

  return (
    <div class="fp">
      <Announcement />
      <AddressBar path={path()} onRefresh={refresh} onUp={up} onMenu={() => setDrawer(true)} menuOpen={drawer()}>
        <SearchBox path={path()} q={q()} />
      </AddressBar>
      <div class="fp-tools">
        <Toolbar open={open} />
      </div>
      <div class="fp-body">
        <TreePane current={path()} onSelect={go} drawer={drawer()} onDrawer={setDrawer} />
        <section ref={main} class="fp-main">
          <Switch>
            <Match when={fl.place().error}>{(m) => failCard(`${t('files.open_failed')}: ${m()}`, fl.retry)}</Match>
            <Match when={dir.state().kind === 'need-password'}>
              <PasswordPrompt onSubmit={dir.submitPassword} />
            </Match>
            <Match when={dir.state().kind === 'no-storage'}>
              <EmptyState kind="no-storage" />
            </Match>
            <Match when={dir.state().kind === 'error'}>
              {failCard(`${t('files.load_failed')}: ${(dir.state() as { message: string }).message}`, () => void dir.retry())}
            </Match>
            <Match when={searching()}>
              <SearchResults view={viewProps} q={q()} onExit={() => navigate(path())} />
            </Match>
            <Match when={dir.state().kind === 'loading'}>
              <div class="fp-center"><Spinner /></div>
            </Match>
            <Match when={dir.data()?.objs.length === 0 && !dir.data()?.hasMore && !pastEnd(dir.data()!) ? dir.data() : undefined}>
              {(d) => (
                <>
                  <HeaderBlock d={d()} />
                  <EmptyState kind="empty" />
                  <ReadmeBlock d={d()} />
                </>
              )}
            </Match>
            <Match when={dir.data()}>
              {(d) => (
                // Keyed by folder so each folder starts scrolled to the top.
                <Show when={d().path} keyed>
                  <Show when={prefs.view === 'grid'} fallback={<FileTable {...viewProps} />}>
                    <FileGrid {...viewProps} />
                  </Show>
                </Show>
              )}
            </Match>
          </Switch>
        </section>
      </div>
      <Show
        when={touchSelecting() && selectedObjs().length > 0}
        fallback={<StatusBar count={count()} selected={selectedObjs()} loaded={loaded()} details={dir.mountDetails(path())} pager={pager()} />}
      >
        <SelectBar open={open} />
      </Show>
      <DropZone />
      <Show when={viewerPath()}>
        {(f) => (
          <ViewerLayer
            path={f()}
            initial={fl.place().data}
            edit={editing() === f()}
            writable={can(Perm.Write) || !!dir.data()?.write}
            onSwitch={(p, pg) => {
              setEditing(null)
              fl.switchFile(p, pg)
            }}
            onClose={(byKey) => {
              closedByKey = byKey
              fl.closeFile()
            }}
            ref={(api) => fl.setGuard(api.canLeave)}
          />
        )}
      </Show>
    </div>
  )
}

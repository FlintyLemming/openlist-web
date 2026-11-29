import { createEffect, createMemo, createSignal, Match, on, Show, Switch } from 'solid-js'
import type { Obj } from '~/api/types'
import { appConfig } from '~/config'
import { t } from '~/i18n'
import { basename, dirname, joinPath } from '~/lib/path'
import { dir, setStoredPassword } from '~/state/files'
import { prefs, setPref } from '~/state/prefs'
import { search, setFilterText } from '~/state/search'
import { hrefFor, loc, navigate } from '~/state/router'
import { dispatchSel, sel, selectedObjs, selectOnOpen, visibleObjs } from '~/state/selection'
import { setting, settingNum } from '~/state/session'
import { Button } from '~/ui/Button'
import { openMenu } from '~/ui/Menu'
import { InfoBar, Spinner } from '~/ui/Feedback'
import { FolderTree } from '~/ui/FolderTree'
import { toast } from '~/ui/Toast'
import { AddressBar } from './AddressBar'
import { Announcement } from './Announcement'
import { EmptyState } from './EmptyState'
import { FileGrid } from './FileGrid'
import { FileTable } from './FileTable'
import { runAction, type ActionId } from './actions'
import { createListKeys } from './listKeys'
import { buildCtx, contextMenu } from './menus'
import { PasswordPrompt } from './PasswordPrompt'
import { HeaderBlock, ReadmeBlock } from './ReadmePanel'
import { SearchBox } from './SearchBox'
import { SearchResults } from './SearchResults'
import { StatusBar } from './StatusBar'
import { Toolbar } from './Toolbar'
import { DropZone } from './upload/DropZone'
import type { FileViewApi, FileViewProps } from './view'

const MIN_TREE = 160
const MAX_TREE = 400

export function FilePage() {
  const path = createMemo(() => loc().path)
  const mode = () => setting('pagination_type') || 'all'
  const page = createMemo(() => (mode() === 'pagination' ? Math.max(1, Math.floor(Number(loc().query.get('page'))) || 1) : 1))
  const q = createMemo(() => loc().query.get('q') ?? '')
  const searching = () => !!q()
  const [dragW, setDragW] = createSignal<number | null>(null)
  const treeW = () => dragW() ?? prefs.treeWidth

  createEffect(
    on([path, page], ([p, pg]) => {
      const pwd = loc().query.get('pwd')
      if (pwd) setStoredPassword(p, pwd)
      void dir.open(p, { page: pg })
    }),
  )
  // A new folder starts unfiltered; keywords in the address run an index search below it.
  createEffect(on(path, () => setFilterText('')))
  createEffect(on([path, q], ([p, kw]) => (kw ? void search.start(p, kw) : search.stop())))

  let view: FileViewApi | undefined
  // Entering or leaving a folder from the list keeps focus (and keyboard mode) in the remounted list.
  let refocus: { keyboard: boolean } | null = null
  const go = (to: string) => {
    const list = document.activeElement?.closest('.ft, .fg')
    refocus = list ? { keyboard: list.classList.contains('kbd') } : null
    navigate(to)
  }
  const open = (o: Obj) => {
    const full = joinPath(path(), o.name)
    if (o.is_dir) go(full)
    else if (searching()) {
      // A hit: its folder opens with the file selected (Task 13 opens the viewer from here too).
      const folder = dirname(full)
      if (folder === path()) {
        // The folder stays the same, so its listing does not reload: select the hit once the results are gone.
        go(folder)
        dispatchSel({ t: 'click', name: basename(full) })
        queueMicrotask(() => view?.reveal(basename(full)))
      } else {
        selectOnOpen(folder, basename(full))
        go(folder)
      }
    } else toast.info(t('files.open_soon')) // Task 13 opens the viewer here
  }
  const up = () => {
    const p = path()
    if (p === '/') return
    selectOnOpen(dirname(p), basename(p))
    go(dirname(p))
  }
  // Paste goes to the folder on screen, whatever is selected.
  const act = (id: ActionId) => void runAction(id, buildCtx(open, id === 'paste' ? 'blank' : undefined))
  const onKeyDown = createListKeys({ view: () => view, open, up, act })
  const onContextMenu = (e: MouseEvent, o: Obj | null) => {
    if (o) {
      if (!sel().selected.has(o.name)) dispatchSel({ t: 'click', name: o.name })
    } else dispatchSel({ t: 'clear' })
    const items = contextMenu(buildCtx(open))
    if (items.length) openMenu({ x: e.clientX, y: e.clientY }, items)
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
      return searching() ? { of: (o: Obj) => dirname(joinPath(path(), o.name)), go: (p: string) => navigate(p) } : undefined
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

  const count = () => {
    if (searching()) return search.hasMore() ? search.total() : visibleObjs().length
    const d = dir.data()
    return !d ? 0 : d.hasMore || mode() === 'pagination' ? d.total : visibleObjs().length
  }
  const pager = () => {
    const d = dir.data()
    if (searching() || mode() !== 'pagination' || !d) return undefined
    const pages = Math.max(1, Math.ceil(d.total / settingNum('default_page_size', 30)))
    return { page: page(), pages, go: (p: number) => navigate(path(), { query: { page: p > 1 ? String(p) : undefined } }) }
  }

  const startDrag = (e: PointerEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = prefs.treeWidth
    const clamp = (x: number) => Math.min(MAX_TREE, Math.max(MIN_TREE, startW + x - startX))
    const move = (ev: PointerEvent) => setDragW(clamp(ev.clientX))
    const done = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', done)
      setPref('treeWidth', clamp(ev.clientX))
      setDragW(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', done)
  }

  const onKeyResize = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    setPref('treeWidth', Math.min(MAX_TREE, Math.max(MIN_TREE, prefs.treeWidth + (e.key === 'ArrowRight' ? 16 : -16))))
  }

  return (
    <div class="fp">
      <Announcement />
      <AddressBar path={path()} onRefresh={() => void dir.open(path(), { page: page(), refresh: true })}>
        <SearchBox path={path()} q={q()} />
      </AddressBar>
      <div class="fp-tools">
        <Toolbar open={open} />
      </div>
      <div class="fp-body">
        <Show when={!prefs.treeCollapsed}>
          <aside class="side" style={{ width: `${treeW()}px` }}>
            <FolderTree current={path()} onSelect={(p) => navigate(p)} />
          </aside>
          <div
            class="fp-split"
            role="separator"
            aria-orientation="vertical"
            aria-label={t('files.tree_resize')}
            aria-valuemin={MIN_TREE}
            aria-valuemax={MAX_TREE}
            aria-valuenow={treeW()}
            tabindex="0"
            onPointerDown={startDrag}
            onKeyDown={onKeyResize}
          />
        </Show>
        <section class="fp-main">
          <Switch>
            <Match when={dir.state().kind === 'need-password'}>
              <PasswordPrompt onSubmit={dir.submitPassword} />
            </Match>
            <Match when={dir.state().kind === 'no-storage'}>
              <EmptyState kind="no-storage" />
            </Match>
            <Match when={dir.state().kind === 'error'}>
              <div class="fp-center fp-fail">
                <InfoBar>{t('files.load_failed')}: {(dir.state() as { message: string }).message}</InfoBar>
                <Button variant="primary" onClick={() => void dir.retry()}>{t('common.retry')}</Button>
              </div>
            </Match>
            <Match when={searching()}>
              <SearchResults view={viewProps} />
            </Match>
            <Match when={dir.state().kind === 'loading'}>
              <div class="fp-center"><Spinner /></div>
            </Match>
            <Match when={dir.data()?.objs.length === 0 && !dir.data()?.hasMore ? dir.data() : undefined}>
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
      <StatusBar count={count()} selected={selectedObjs()} details={dir.mountDetails(path())} pager={pager()} />
      <DropZone />
    </div>
  )
}

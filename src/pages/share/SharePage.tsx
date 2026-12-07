import { createEffect, createMemo, createSignal, Match, on, onCleanup, Show, Switch } from 'solid-js'
import { fsGet, fsList } from '~/api/fs'
import type { FsGetData, Obj } from '~/api/types'
import { appConfig } from '~/config'
import { locale, t, type DictKey } from '~/i18n'
import { typeLabel } from '~/lib/filetype'
import { shareUrl } from '~/lib/links'
import { basename, dirname, joinPath, normalizePath } from '~/lib/path'
import { emptySel, reduceSel, selSummary, type Sel, type SelAction } from '~/lib/selection'
import { sortObjs, type SortState } from '~/lib/sort'
import type { DirData } from '~/state/files'
import { prefs } from '~/state/prefs'
import { hrefFor, loc, navigate } from '~/state/router'
import { settingBool } from '~/state/session'
import { narrow } from '~/state/viewport'
import { Button, IconButton } from '~/ui/Button'
import { Spinner } from '~/ui/Feedback'
import { returnFocus, setFocusHome } from '~/ui/focus'
import { Icon } from '~/ui/Icon'
import { openMenu, openSheet } from '~/ui/Menu'
import { AddressBar } from '~/pages/files/AddressBar'
import { FileGrid } from '~/pages/files/FileGrid'
import { copyLines, saveLink } from '~/pages/files/fileOps'
import { FileTable } from '~/pages/files/FileTable'
import { shouldHandlePageSelectAll } from '~/pages/files/keyboard'
import { loadChunk } from '~/pages/files/lazyOps'
import { PasswordPrompt } from '~/pages/files/PasswordPrompt'
import { HeaderBlock, ReadmeBlock } from '~/pages/files/ReadmePanel'
import { Selection, StatusBar } from '~/pages/files/StatusBar'
import { setTouchSelecting, touchSelecting } from '~/pages/files/touch'
import type { FileViewApi, FileViewProps } from '~/pages/files/view'
import { ViewerLayer } from '~/pages/files/ViewerLayer'
import { ShareSingle } from './ShareSingle'
import { createShareKeys, shareMenuItems, sharePackageSource, shareViewerSource } from './shareSource'
import { createShareStore, sessionCodes, sharePath } from './shareStore'
import { ShareToolbar } from './ShareToolbar'
import { ShareTopBar } from './ShareTopBar'

const VIEWER_MARK = 'olwShareViewerOf'
const isCoarsePointer = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

function ShareSelectBar(props: {
  selected: readonly Obj[]
  allSelected: boolean
  canMore: boolean
  onSelectAll: () => void
  onMore: (e: MouseEvent) => void
  onClear: () => void
}) {
  let bar!: HTMLDivElement
  const keepFocus = (e: MouseEvent) => e.preventDefault()
  onCleanup(() => {
    if (bar.contains(document.activeElement)) returnFocus(null)
  })
  return (
    <div ref={bar} class="selbar" role="toolbar" aria-label={t('files.toolbar')}>
      <span class="selbar-count">
        <Selection objs={props.selected} />
      </span>
      <Button onMouseDown={keepFocus} onClick={() => (props.allSelected ? props.onClear() : props.onSelectAll())}>
        {props.allSelected ? t('act.deselectAll') : t('act.selectAll')}
      </Button>
      <Button icon="more" aria-haspopup="menu" disabled={!props.canMore} onMouseDown={keepFocus} onClick={props.onMore}>
        {t('tool.more')}
      </Button>
      <IconButton icon="close" variant="ghost" label={t('common.cancel')} onMouseDown={keepFocus} onClick={props.onClear} />
    </div>
  )
}

/** Anonymous share browsing page (`/@s/{sid}/…`, spec §11.1) with optional `share_preview` viewer. */
export default function SharePage(props: { sid: string; path: string }) {
  const store = createShareStore({
    get: (path, pwd, signal) => fsGet(path, pwd, signal, { anonymous: true }),
    list: (path, pwd, signal) => fsList({ path, password: pwd, perPage: 0 }, signal, { anonymous: true }),
    codes: sessionCodes,
  })
  onCleanup(() => store.dispose())

  let expectKnown: { sid: string; path: string } | null = null
  let loadedSid = ''
  let main!: HTMLElement
  let view: FileViewApi | undefined
  let closedByKey = false
  let lastPointer = 'mouse'

  const [sort, setSort] = createSignal<SortState>({ key: null, dir: 'asc' })
  const [sel, setSel] = createSignal<Sel>(emptySel)
  const [viewerPath, setViewerPath] = createSignal<string | null>(null)
  const [singlePreview, setSinglePreview] = createSignal(false)

  const canPreview = () => settingBool('share_preview')
  const downloadDefault = () => settingBool('share_preview_download_by_default')
  const folderPath = () => store.listing()?.path ?? '/'
  const title = () => store.name() || t('share.page_title')

  onCleanup(setFocusHome(() => (viewerPath() || singlePreview() ? null : main?.querySelector<HTMLElement>('.ft, .fg') ?? null)))

  const sortedObjs = createMemo(() =>
    sortObjs(store.listing()?.objs ?? [], sort(), locale(), (o) => typeLabel(o, (k) => t(k as DictKey))),
  )
  const order = createMemo(() => sortedObjs().map((o) => o.name))
  const summary = createMemo(() => selSummary(sel().selected, order()))
  const selectedObjs = createMemo(() => sortedObjs().filter((o) => sel().selected.has(o.name)))
  const dispatch = (a: SelAction) => setSel((s) => reduceSel(s, a, order()))

  createEffect(
    on([() => props.sid, () => props.path], ([sid, path]) => {
      const norm = normalizePath(path)
      setSinglePreview(false)
      if (sid === loadedSid && store.state().kind === 'folder' && viewerPath() === norm) return
      if (sid === loadedSid && store.state().kind === 'folder' && viewerPath() !== null && norm === folderPath()) {
        const name = basename(viewerPath()!)
        setViewerPath(null)
        if (order().includes(name)) {
          setSel({ selected: new Set([name]), cursor: name, anchor: name })
          view?.reveal(name)
          view?.focus(closedByKey)
        }
        closedByKey = false
        return
      }
      setViewerPath(null)
      loadedSid = sid
      const knownDir = !!expectKnown && expectKnown.sid === sid && expectKnown.path === norm
      expectKnown = null
      void store.open(sid, norm, { knownDir, pwd: loc().query.get('pwd') || undefined })
    }),
  )

  createEffect(on(() => props.sid, () => setSort({ key: null, dir: 'asc' })))

  createEffect(
    on([folderPath, store.deepFile], ([, df]) => {
      setTouchSelecting(false)
      if (df) {
        const name = basename(df)
        setSel({ selected: new Set([name]), cursor: name, anchor: name })
        if (canPreview()) setViewerPath(df)
      } else setSel(emptySel)
    }),
  )

  const dirData = createMemo((): DirData | null => {
    const l = store.listing()
    return l
      ? { path: l.path, objs: l.objs, allObjs: [], total: l.objs.length, page: 1, hasMore: false, readme: l.readme, header: l.header, write: false, provider: '' }
      : null
  })

  const fileLink = (name: string) => shareUrl(appConfig.apiBase, props.sid, joinPath(folderPath(), name), store.code())
  const singleLink = () => shareUrl(appConfig.apiBase, props.sid, '/', store.code())
  const goSub = (sub: string, knownDir = false) => {
    const norm = normalizePath(sub)
    if (knownDir) expectKnown = { sid: props.sid, path: norm }
    navigate(sharePath(props.sid, norm))
  }
  const up = () => { if (folderPath() !== '/') goSub(dirname(folderPath()), true) }

  const openPreview = (fileSub: string) => {
    const norm = normalizePath(fileSub)
    const folder = folderPath()
    setViewerPath(norm)
    navigate(sharePath(props.sid, norm))
    history.replaceState({ [VIEWER_MARK]: folder }, '')
  }
  const switchPreview = (nextSub: string) => {
    const st: unknown = history.state
    const norm = normalizePath(nextSub)
    setViewerPath(norm)
    navigate(sharePath(props.sid, norm), { replace: true })
    history.replaceState(st, '')
  }
  const closePreview = (byKey: boolean) => {
    const folder = folderPath()
    closedByKey = byKey
    if ((history.state as Record<string, unknown> | null)?.[VIEWER_MARK] === folder) history.back()
    else if (normalizePath(props.path) === folder) { setViewerPath(null); closedByKey = false }
    else navigate(sharePath(props.sid, folder), { replace: true })
  }

  const downloadFiles = (objs: readonly Obj[]) => { for (const o of objs) if (!o.is_dir) saveLink(fileLink(o.name), o.name) }
  const copyFileLinks = (objs: readonly Obj[]) => {
    const links = objs.filter((o) => !o.is_dir).map((o) => fileLink(o.name))
    if (links.length) void copyLines(links)
  }
  const packObjs = async (objs: readonly Obj[]) => {
    if (!objs.length) return
    const m = await loadChunk(() => import('~/pages/files/package/PackageDialog'))
    if (m) await m.packageDownload({ dir: folderPath(), objs, source: sharePackageSource(props.sid, store.code()) })
  }
  const openObj = (o: Obj) => {
    if (o.is_dir) goSub(joinPath(folderPath(), o.name), true)
    else if (canPreview() && !downloadDefault()) openPreview(joinPath(folderPath(), o.name))
    else saveLink(fileLink(o.name), o.name)
  }

  const onKeyDown = createShareKeys({ view: () => view, sel, order, objs: sortedObjs, selected: selectedObjs, dispatch, onOpen: openObj, onUp: up })
  const onPageKeyDown = (e: KeyboardEvent) => {
    if (!shouldHandlePageSelectAll(e)) return
    if (store.state().kind !== 'folder' || viewerPath() || singlePreview() || sortedObjs().length === 0) return
    e.preventDefault()
    dispatch({ t: 'all' })
    view?.focus()
  }
  window.addEventListener('keydown', onPageKeyDown)
  onCleanup(() => window.removeEventListener('keydown', onPageKeyDown))

  const menuItemsFor = (picked: readonly Obj[]) =>
    shareMenuItems({
      picked,
      canPreview: canPreview(),
      canPackage: settingBool('package_download'),
      onOpen: openObj,
      onPreview: (f) => openPreview(joinPath(folderPath(), f.name)),
      onDownload: downloadFiles,
      onPackage: (xs) => void packObjs(xs),
      onCopy: copyFileLinks,
    })

  const selectMenuItems = createMemo(() => menuItemsFor(selectedObjs()))
  const openSelectMore = (e: MouseEvent) => {
    const items = selectMenuItems()
    if (items.length) openSheet(items, t('tool.more'), e.currentTarget as HTMLElement)
  }

  const isTouchContext = (e: MouseEvent, at?: { x: number; y: number }) => {
    const p = (e as PointerEvent).pointerType
    if (p) return p === 'touch'
    if (at) return false
    return lastPointer === 'touch' || narrow() || isCoarsePointer()
  }

  const onContextMenu = (e: MouseEvent, o: Obj | null, at?: { x: number; y: number }) => {
    if (!o) return dispatch({ t: 'clear' })
    if (!sel().selected.has(o.name)) dispatch({ t: 'click', name: o.name })
    const items = menuItemsFor(selectedObjs())
    if (!items.length) return
    if (isTouchContext(e, at)) openSheet(items)
    else openMenu(at ?? { x: e.clientX, y: e.clientY }, items, { keyboard: !!at })
  }

  const refresh = () => void store.open(props.sid, folderPath(), { knownDir: true })

  const folderViewerSource = createMemo(() => shareViewerSource({ sid: props.sid, code: store.code, listing: sortedObjs }))
  const singleViewerSource = createMemo(() => shareViewerSource({ sid: props.sid, code: store.code, listing: () => [] }))

  const viewProps: FileViewProps = {
    get objs() { return sortedObjs() },
    get sel() { return sel() },
    dispatch,
    hrefOf: (o) => hrefFor(appConfig.basePath, sharePath(props.sid, joinPath(folderPath(), o.name))),
    onOpen: openObj,
    onContextMenu,
    onKeyDown,
    sort: { get state() { return sort() }, set: setSort },
    get before() { return <Show when={dirData()}>{(d) => <HeaderBlock d={d()} />}</Show> },
    get after() { return <Show when={dirData()}>{(d) => <ReadmeBlock d={d()} />}</Show> },
    ref: (api) => { view = api },
  }

  return (
    <div class="app-shell shp">
      <ShareTopBar title={title()} />
      <main
        ref={main}
        class="app-main shp-body"
        onPointerDown={(e) => {
          lastPointer = e.pointerType || 'mouse'
        }}
      >
        <Switch>
          <Match when={store.state().kind === 'loading'}>
            <div class="fp-center"><Spinner /></div>
          </Match>
          <Match when={store.state().kind === 'code' ? (store.state() as { kind: 'code'; wrong: boolean }) : null}>
            {(st) => (
              <PasswordPrompt
                wrong={st().wrong}
                text={{ title: t('share.code_title'), label: t('share.code_label'), wrong: t('share.code_wrong'), submit: t('share.open') }}
                onSubmit={(c) => store.submitCode(c)}
              />
            )}
          </Match>
          <Match when={store.state().kind === 'failed' ? (store.state() as { kind: 'failed'; code: number; message: string; gone: boolean }) : null}>
            {(st) => (
              <div class="empty">
                <Icon name="warning" size={32} />
                <div class="empty-title">{st().gone ? t('share.gone') : t('share.failed')}</div>
                <Show when={st().message}><div class="empty-hint">{st().message}</div></Show>
                <Button variant="primary" onClick={() => void store.retry()}>{t('common.retry')}</Button>
              </div>
            )}
          </Match>
          <Match when={store.state().kind === 'file' ? (store.state() as { kind: 'file'; obj: FsGetData }) : null}>
            {(st) => (
              <>
                <ShareSingle
                  obj={st().obj}
                  onPreview={canPreview() ? () => setSinglePreview(true) : undefined}
                  onDownload={() => saveLink(singleLink(), st().obj.name)}
                  onCopyLink={() => void copyLines([singleLink()])}
                />
                <Show when={singlePreview()}>
                  <ViewerLayer
                    path="/"
                    initial={{ ...st().obj, raw_url: singleLink() }}
                    writable={false}
                    source={singleViewerSource()}
                    onSwitch={() => {}}
                    onClose={() => setSinglePreview(false)}
                  />
                </Show>
              </>
            )}
          </Match>
          <Match when={store.state().kind === 'folder'}>
            <div class="fp">
              <AddressBar path={folderPath()} rootLabel={title()} noTree go={(p) => goSub(p)} onUp={up} onRefresh={refresh} />
              <ShareToolbar
                selected={selectedObjs()}
                canPackage={settingBool('package_download')}
                canPreview={canPreview()}
                onPreview={() => {
                  const f = selectedObjs()[0]
                  if (f && !f.is_dir) openPreview(joinPath(folderPath(), f.name))
                }}
                onDownload={() => downloadFiles(selectedObjs())}
                onPackage={() => void packObjs(selectedObjs())}
                onCopyLinks={() => copyFileLinks(selectedObjs())}
                onRefresh={refresh}
                canSelectAll={sortedObjs().length > 0}
                allSelected={summary().all}
                onSelectAll={() => {
                  dispatch({ t: 'all' })
                  setTouchSelecting(selectedObjs().length > 0)
                }}
                onClearSelection={() => {
                  dispatch({ t: 'clear' })
                  setTouchSelecting(false)
                }}
              />
              <div class="fp-main">
                <Show
                  when={sortedObjs().length > 0}
                  fallback={
                    <>
                      <Show when={dirData()}>{(d) => <HeaderBlock d={d()} />}</Show>
                      <div class="empty"><div class="empty-title">{t('files.empty')}</div></div>
                      <Show when={dirData()}>{(d) => <ReadmeBlock d={d()} />}</Show>
                    </>
                  }
                >
                  <Show when={prefs.view === 'grid'} fallback={<FileTable {...viewProps} />}>
                    <FileGrid {...viewProps} />
                  </Show>
                </Show>
              </div>
              <Show
                when={touchSelecting() && selectedObjs().length > 0}
                fallback={<StatusBar count={sortedObjs().length} selected={selectedObjs()} />}
              >
                <ShareSelectBar
                  selected={selectedObjs()}
                  allSelected={summary().all}
                  canMore={selectMenuItems().length > 0}
                  onSelectAll={() => dispatch({ t: 'all' })}
                  onMore={openSelectMore}
                  onClear={() => dispatch({ t: 'clear' })}
                />
              </Show>
              <Show when={viewerPath()}>
                {(vp) => (
                  <ViewerLayer path={vp()} writable={false} source={folderViewerSource()} onSwitch={switchPreview} onClose={closePreview} />
                )}
              </Show>
            </div>
          </Match>
        </Switch>
      </main>
    </div>
  )
}

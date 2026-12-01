import { createEffect, createMemo, createSignal, Match, on, onCleanup, Show, Switch } from 'solid-js'
import { fsGet, fsList } from '~/api/fs'
import { fetchOk } from '~/api/raw'
import type { Obj } from '~/api/types'
import { appConfig } from '~/config'
import { locale, t, type DictKey } from '~/i18n'
import { typeLabel } from '~/lib/filetype'
import { shareUrl } from '~/lib/links'
import { basename, dirname, joinPath, normalizePath } from '~/lib/path'
import { emptySel, reduceSel, type Sel, type SelAction } from '~/lib/selection'
import { sortObjs, type SortState } from '~/lib/sort'
import { createTypeahead, findByPrefix } from '~/lib/typeahead'
import type { DirData } from '~/state/files'
import { prefs } from '~/state/prefs'
import { hrefFor, loc, navigate } from '~/state/router'
import { settingBool } from '~/state/session'
import { Button } from '~/ui/Button'
import { Spinner } from '~/ui/Feedback'
import { setFocusHome } from '~/ui/focus'
import { Icon } from '~/ui/Icon'
import { openMenu, openSheet, type MenuItem } from '~/ui/Menu'
import { AddressBar } from '~/pages/files/AddressBar'
import { FileGrid } from '~/pages/files/FileGrid'
import { copyLines, saveLink } from '~/pages/files/fileOps'
import { FileTable } from '~/pages/files/FileTable'
import { fileKeymap } from '~/pages/files/keyboard'
import { loadChunk } from '~/pages/files/lazyOps'
import type { PackageSource } from '~/pages/files/package/PackageDialog'
import { PasswordPrompt } from '~/pages/files/PasswordPrompt'
import { HeaderBlock, ReadmeBlock } from '~/pages/files/ReadmePanel'
import { StatusBar } from '~/pages/files/StatusBar'
import { setTouchSelecting } from '~/pages/files/touch'
import type { FileViewApi, FileViewProps } from '~/pages/files/view'
import { ShareSingle } from './ShareSingle'
import { createShareStore, sessionCodes, sharePath } from './shareStore'
import { ShareToolbar } from './ShareToolbar'
import { ShareTopBar } from './ShareTopBar'

const emptyStream = () => new ReadableStream<Uint8Array>({ start(c) { c.close() } })

/** Anonymous share browsing page (`/@s/{sid}/…`, spec §11.1). */
export default function SharePage(props: { sid: string; path: string }) {
  const store = createShareStore({
    get: (path, pwd, signal) => fsGet(path, pwd, signal, { anonymous: true }),
    list: (path, pwd, signal) => fsList({ path, password: pwd, perPage: 0 }, signal, { anonymous: true }),
    codes: sessionCodes,
  })
  onCleanup(() => store.dispose())

  let expectKnown: { sid: string; path: string } | null = null
  let main!: HTMLElement
  let view: FileViewApi | undefined
  const typeahead = createTypeahead()

  const [sort, setSort] = createSignal<SortState>({ key: null, dir: 'asc' })
  const [sel, setSel] = createSignal<Sel>(emptySel)

  onCleanup(setFocusHome(() => main?.querySelector<HTMLElement>('.ft, .fg') ?? null))

  createEffect(
    on([() => props.sid, () => props.path], ([sid, path]) => {
      const norm = normalizePath(path)
      const knownDir = !!expectKnown && expectKnown.sid === sid && expectKnown.path === norm
      expectKnown = null
      const urlPwd = loc().query.get('pwd') || undefined
      void store.open(sid, norm, { knownDir, pwd: urlPwd })
    }),
  )

  createEffect(
    on(
      () => props.sid,
      () => setSort({ key: null, dir: 'asc' }),
    ),
  )

  const folderPath = () => store.listing()?.path ?? '/'
  const title = () => store.name() || t('share.page_title')

  createEffect(
    on([folderPath, store.deepFile], ([, df]) => {
      setTouchSelecting(false)
      if (df) {
        const name = basename(df)
        setSel({ selected: new Set([name]), cursor: name, anchor: name })
      } else {
        setSel(emptySel)
      }
    }),
  )

  const sortedObjs = createMemo(() =>
    sortObjs(store.listing()?.objs ?? [], sort(), locale(), (o) => typeLabel(o, (k) => t(k as DictKey))),
  )
  const order = createMemo(() => sortedObjs().map((o) => o.name))
  const selectedObjs = createMemo(() => sortedObjs().filter((o) => sel().selected.has(o.name)))
  const dispatch = (a: SelAction) => setSel((s) => reduceSel(s, a, order()))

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
  const up = () => {
    const p = folderPath()
    if (p !== '/') goSub(dirname(p), true)
  }

  const downloadFiles = (objs: readonly Obj[]) => {
    for (const o of objs) if (!o.is_dir) saveLink(fileLink(o.name), o.name)
  }
  const copyFileLinks = (objs: readonly Obj[]) => {
    const links = objs.filter((o) => !o.is_dir).map((o) => fileLink(o.name))
    if (links.length) void copyLines(links)
  }
  const packObjs = async (objs: readonly Obj[]) => {
    if (!objs.length) return
    const m = await loadChunk(() => import('~/pages/files/package/PackageDialog'))
    if (!m) return
    const sid = props.sid
    const code = store.code()
    const source: PackageSource = {
      list: (path, signal) => fsList({ path: sharePath(sid, path), password: code, perPage: 0 }, signal, { anonymous: true }),
      link: (f) => shareUrl(appConfig.apiBase, sid, f.path, code),
      async open(f, signal) {
        const r = await fetchOk(shareUrl(appConfig.apiBase, sid, f.path, code), { signal })
        return r.body ?? emptyStream()
      },
    }
    await m.packageDownload({ dir: folderPath(), objs, source })
  }

  const openObj = (o: Obj) => {
    if (o.is_dir) goSub(joinPath(folderPath(), o.name), true)
    else saveLink(fileLink(o.name), o.name)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    const k = fileKeymap(e, view?.metrics())
    if (!k) return
    e.preventDefault()
    if ('action' in k) {
      dispatch(k.action)
      const cur = sel().cursor
      if (cur) view?.reveal(cur)
    } else if ('type' in k) {
      const hit = findByPrefix(order(), typeahead(k.type), sel().cursor)
      if (hit) {
        dispatch({ t: 'click', name: hit })
        view?.reveal(hit)
      }
    } else if (k.command === 'open') {
      const target = selectedObjs().length === 1 ? selectedObjs()[0] : sortedObjs().find((o) => o.name === sel().cursor)
      if (target) openObj(target)
    } else if (k.command === 'up') {
      up()
    } else if (k.command === 'selectAll') {
      dispatch({ t: 'all' })
    }
  }

  const onContextMenu = (e: MouseEvent, o: Obj | null, at?: { x: number; y: number }) => {
    if (o) {
      if (!sel().selected.has(o.name)) dispatch({ t: 'click', name: o.name })
    } else {
      dispatch({ t: 'clear' })
      return
    }
    const picked = selectedObjs()
    const files = picked.filter((x) => !x.is_dir)
    const items: MenuItem[] = []
    if (picked.length === 1 && picked[0]!.is_dir) {
      items.push({ id: 'open', label: t('act.open'), shortcut: 'Enter', onSelect: () => openObj(picked[0]!) })
    }
    if (files.length) {
      items.push({ id: 'download', label: t('share.download'), icon: 'download', onSelect: () => downloadFiles(files) })
    }
    if (settingBool('package_download') && (picked.length > 1 || picked.some((x) => x.is_dir))) {
      items.push({ id: 'package', label: t('act.packageDownload'), icon: 'download', onSelect: () => void packObjs(picked) })
    }
    if (files.length) {
      items.push({ id: 'copy', label: t('share.copy_links'), icon: 'link', onSelect: () => copyFileLinks(files) })
    }
    if (!items.length) return
    if ((e as PointerEvent).pointerType === 'touch') openSheet(items)
    else openMenu(at ?? { x: e.clientX, y: e.clientY }, items, { keyboard: !!at })
  }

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
      <main ref={main} class="app-main shp-body">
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
          <Match when={store.state().kind === 'file' ? (store.state() as { kind: 'file'; obj: import('~/api/types').FsGetData }) : null}>
            {(st) => (
              <ShareSingle
                obj={st().obj}
                onDownload={() => saveLink(singleLink(), st().obj.name)}
                onCopyLink={() => void copyLines([singleLink()])}
              />
            )}
          </Match>
          <Match when={store.state().kind === 'folder'}>
            <div class="fp">
              <AddressBar path={folderPath()} rootLabel={title()} noTree go={(p) => goSub(p)} onUp={up} onRefresh={() => void store.retry()} />
              <ShareToolbar
                selected={selectedObjs()}
                canPackage={settingBool('package_download')}
                onDownload={() => downloadFiles(selectedObjs())}
                onPackage={() => void packObjs(selectedObjs())}
                onCopyLinks={() => copyFileLinks(selectedObjs())}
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
              <StatusBar count={sortedObjs().length} selected={selectedObjs()} />
            </div>
          </Match>
        </Switch>
      </main>
    </div>
  )
}

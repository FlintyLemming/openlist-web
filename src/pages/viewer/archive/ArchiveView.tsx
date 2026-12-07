import { createEffect, createMemo, createSignal, For, Match, on, onCleanup, Show, Switch } from 'solid-js'
import {
  archiveInnerUrl,
  ArchivePasswordError,
  fsArchiveList,
  fsArchiveMeta,
  indexArchiveTree,
  joinInnerPath,
  normalizeInnerPath,
  type ArchiveDirEntry,
  type ArchiveMetaData,
  type ArchiveSortHint,
} from '~/api/archive'
import { fsDecompress } from '~/api/fs'
import type { Obj } from '~/api/types'
import { locale, t, type DictKey } from '~/i18n'
import { fileKind, typeLabel } from '~/lib/filetype'
import { formatDate, formatSize } from '~/lib/format'
import { basename, dirname } from '~/lib/path'
import { nextSort, sortObjs, type SortKey, type SortState } from '~/lib/sort'
import { decompressDialog } from '~/pages/files/dialogs/DecompressDialog'
import { saveLink } from '~/pages/files/fileOps'
import { afterTasks, afterTasksUnder, failed, noteTasks, refreshDirs } from '~/pages/files/ops'
import { PasswordPrompt } from '~/pages/files/PasswordPrompt'
import { isCoarsePointer } from '~/pages/files/touch'
import { account } from '~/state/session'
import { narrow } from '~/state/viewport'
import { Button, IconButton } from '~/ui/Button'
import { Spinner } from '~/ui/Feedback'
import { FileIcon } from '~/ui/FileIcon'
import { Icon } from '~/ui/Icon'
import { VirtualList, type VirtualListApi } from '~/ui/VirtualList'
import type { ViewCtx } from '../context'
import { Failed, Notice } from '../parts'
import { Viewer } from '../Viewer'
import { createArchiveViewerSource, innerFileData } from './archiveSource'
import { ensureArchiveDict, ta } from './dict'

type Stage =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'password'; wrong: boolean; manual?: boolean }
  | { kind: 'ready' }
  | { kind: 'error'; message: string }

function initialSort(hint?: ArchiveSortHint): SortState {
  const ob = hint?.order_by
  const key: SortKey = ob === 'size' || ob === 'modified' || ob === 'name' ? ob : 'name'
  const dir: 'asc' | 'desc' = hint?.order_direction === 'desc' ? 'desc' : 'asc'
  return { key, dir }
}

/**
 * Full archive browser inside `Viewer`:
 * - Supports both `meta.content` trees (ZIP/7z/RAR) and lazy `fsArchiveList` (ISO / `.tar.*` subdirs).
 * - Handles `code: 202`, verifies encrypted ZIP passwords via `fsArchiveList('/')`, and offers a manual password button
 *   for content-only encrypted 7z/RAR archives.
 * - Reuses `Viewer` via `createArchiveViewerSource` for nested inner-file previews and `DecompressDialog` for selective
 *   `inner_path` extraction.
 */
export function ArchiveView(props: { ctx: ViewCtx }) {
  const ctx = props.ctx
  const policy = ctx.archive
  void ensureArchiveDict()

  const autoStart = Boolean(policy?.previewByDefault())
  const [started, setStarted] = createSignal(autoStart)
  const [stage, setStage] = createSignal<Stage>(autoStart ? { kind: 'loading' } : { kind: 'idle' })
  const [meta, setMeta] = createSignal<ArchiveMetaData | null>(null)
  const [archivePass, setArchivePass] = createSignal('')
  const [innerPath, setInnerPath] = createSignal('/')
  const [objs, setObjs] = createSignal<Obj[]>([])
  const [dirBusy, setDirBusy] = createSignal(false)
  const [dirError, setDirError] = createSignal('')
  const [filter, setFilter] = createSignal('')
  const [sort, setSort] = createSignal<SortState>({ key: 'name', dir: 'asc' })
  const [commentOpen, setCommentOpen] = createSignal(false)
  const [cursor, setCursor] = createSignal<string | null>(null)
  const [previewPath, setPreviewPath] = createSignal<string | null>(null)

  let tree = new Map<string, ArchiveDirEntry>()
  let ctrl: AbortController | null = null
  let reqSeq = 0
  let listEl: HTMLDivElement | undefined
  let vl: VirtualListApi | undefined

  const apiPath = () => policy?.apiPath(ctx.path) ?? ctx.path
  const dirPassword = () => policy?.password(ctx.path) ?? ''
  const anonymous = () => Boolean(policy?.anonymous)
  const canDecompress = () => Boolean(policy?.canDecompress())
  const sharePwd = () => policy?.sharePwd?.() ?? ''

  const abortInflight = () => {
    reqSeq++
    ctrl?.abort()
    ctrl = null
  }

  ctx.setSwipeDisabled?.(true)
  onCleanup(() => {
    abortInflight()
    ctx.setSwipeDisabled?.(false)
    ctx.onKey(null)
  })

  async function openDir(target: string, refresh = false): Promise<void> {
    const norm = normalizeInnerPath(target)
    const cached = !refresh ? tree.get(norm) : undefined
    setInnerPath(norm)
    setFilter('')
    setDirError('')
    setCursor(null)
    if (cached?.loaded) {
      setDirBusy(false)
      setObjs(cached.objs)
      return
    }
    abortInflight()
    const mySeq = reqSeq
    const ac = (ctrl = new AbortController())
    setDirBusy(true)
    try {
      const r = await fsArchiveList(apiPath(), dirPassword(), archivePass(), norm, refresh, {
        signal: ac.signal,
        anonymous: anonymous(),
      })
      if (mySeq !== reqSeq || ac.signal.aborted || r.code === -1) return
      if (r.code !== 200 || !r.data) {
        setDirError(r.message || ta('archive.load_failed'))
        setObjs([])
        return
      }
      const list = r.data.content ?? []
      tree.set(norm, { objs: list, loaded: true })
      setObjs(list)
    } catch (e) {
      if (mySeq !== reqSeq || ac.signal.aborted) return
      if (e instanceof ArchivePasswordError) {
        setStage({ kind: 'password', wrong: Boolean(archivePass()) })
        return
      }
      setDirError(e instanceof Error ? e.message : ta('archive.load_failed'))
      setObjs([])
    } finally {
      if (mySeq === reqSeq) setDirBusy(false)
    }
  }

  async function loadMeta(o: { pass: string; refresh: boolean; fromPrompt?: boolean; keepDir?: string }): Promise<void> {
    abortInflight()
    const mySeq = reqSeq
    const ac = (ctrl = new AbortController())
    const callOpts = { signal: ac.signal, anonymous: anonymous() }
    if (!o.fromPrompt) setStage({ kind: 'loading' })
    setDirError('')
    try {
      const r = await fsArchiveMeta(apiPath(), dirPassword(), o.pass, o.refresh, callOpts)
      if (mySeq !== reqSeq || ac.signal.aborted || r.code === -1) return
      if (r.code !== 200 || !r.data) {
        setStage({ kind: 'error', message: r.message || ta('archive.load_failed') })
        return
      }
      const m = r.data
      let verifiedRoot: Obj[] | null = null
      if (m.encrypted) {
        if (!o.pass) {
          setStage({ kind: 'password', wrong: Boolean(o.fromPrompt) })
          return
        }
        // Encrypted ZIPs return code 200 + unencrypted Central Directory on GetMeta even for wrong passwords;
        // explicitly verify the password against `archive/list("/")` before unlocking.
        const check = await fsArchiveList(apiPath(), dirPassword(), o.pass, '/', o.refresh, callOpts)
        if (mySeq !== reqSeq || ac.signal.aborted || check.code === -1) return
        if (check.code !== 200) {
          setStage({ kind: 'error', message: check.message || ta('archive.load_failed') })
          return
        }
        verifiedRoot = check.data?.content ?? []
      }

      tree = indexArchiveTree(m.content)
      if (m.content === null && verifiedRoot !== null) {
        tree.set('/', { objs: verifiedRoot, loaded: true })
      }
      setMeta(m)
      setArchivePass(o.pass)
      setSort(initialSort(m.sort))
      setStage({ kind: 'ready' })

      const want = o.keepDir ? normalizeInnerPath(o.keepDir) : '/'
      const isLazyTarget = (target: string) => {
        if (m.content === null) return true
        let cur = target
        while (cur !== '/') {
          const entry = tree.get(cur)
          if (entry && !entry.loaded) return true
          cur = dirname(cur)
        }
        return false
      }
      if (tree.get(want)?.loaded) {
        await openDir(want, false)
      } else if (isLazyTarget(want)) {
        await openDir(want, o.refresh)
      } else {
        await openDir('/', false)
      }
    } catch (e) {
      if (mySeq !== reqSeq || ac.signal.aborted) return
      if (e instanceof ArchivePasswordError) {
        setStage({ kind: 'password', wrong: Boolean(o.fromPrompt || o.pass), manual: Boolean(meta()) })
        return
      }
      setStage({ kind: 'error', message: e instanceof Error ? e.message : ta('archive.load_failed') })
    }
  }

  createEffect(
    on(started, (ok) => {
      if (ok) void loadMeta({ pass: '', refresh: false })
    }),
  )

  const filteredObjs = createMemo(() => {
    const q = filter().trim().toLowerCase()
    const list = objs()
    return q ? list.filter((o) => o.name.toLowerCase().includes(q)) : list
  })

  const displayedObjs = createMemo(() =>
    sortObjs(filteredObjs(), sort(), locale(), (o) => typeLabel(o, (k) => t(k as DictKey))),
  )

  const crumbs = createMemo(() => {
    const p = innerPath()
    if (p === '/') return []
    const segs = p.slice(1).split('/')
    return segs.map((label, i) => ({ label, path: '/' + segs.slice(0, i + 1).join('/') }))
  })

  const goUp = () => {
    if (innerPath() === '/') return
    void openDir(dirname(innerPath()))
  }

  const downloadEntry = (o: Obj) => {
    const m = meta()
    if (!m || o.is_dir) return
    const p = joinInnerPath(innerPath(), o.name)
    saveLink(archiveInnerUrl(m.raw_url, m.sign, p, archivePass(), { mode: 'direct', sharePwd: sharePwd() }), o.name)
  }

  const extractEntry = async (o: Obj) => {
    if (!canDecompress()) return
    const targetInner = joinInnerPath(innerPath(), o.name)
    const pick = await decompressDialog({ name: o.name, dir: ctx.folder, initialPass: archivePass() })
    if (!pick) return
    const r = await fsDecompress({
      srcDir: ctx.folder,
      dstDir: pick.dst,
      names: [ctx.data.name],
      archivePass: pick.pass,
      innerPath: targetInner,
      cacheFull: targetInner === '/',
      putIntoNewDir: pick.newDir,
      overwrite: pick.overwrite,
    })
    if (failed(r)) return
    const tasks = noteTasks(r, '/@transfer/decompress')
    if (tasks.length) {
      const who = account()
      void afterTasks('decompress', tasks).then(async (same) => {
        if (!same || account() !== who) return
        await refreshDirs([pick.dst])
        if (account() !== who) return
        if (await afterTasksUnder('decompress_upload', pick.dst)) await refreshDirs([pick.dst], { deepTree: true })
      })
    } else {
      await refreshDirs([pick.dst])
    }
  }

  const openEntry = (o: Obj) => {
    const target = joinInnerPath(innerPath(), o.name)
    if (o.is_dir) void openDir(target)
    else setPreviewPath(target)
  }

  ctx.onKey((e, typing) => {
    if (typing || e.ctrlKey || e.metaKey || e.altKey || stage().kind !== 'ready' || previewPath() !== null) return false
    const list = displayedObjs()
    if (e.key === 'Backspace') {
      if (innerPath() === '/') return false
      goUp()
      return true
    }
    if (!list.length) return false
    const idx = cursor() ? list.findIndex((o) => o.name === cursor()) : -1
    if (e.key === 'ArrowDown') {
      const next = Math.min(list.length - 1, idx + 1)
      setCursor(list[next]!.name)
      vl?.scrollToIndex(next)
      return true
    }
    if (e.key === 'ArrowUp') {
      const prev = idx <= 0 ? 0 : idx - 1
      setCursor(list[prev]!.name)
      vl?.scrollToIndex(prev)
      return true
    }
    if (e.key === 'Home') {
      setCursor(list[0]!.name)
      vl?.scrollToIndex(0)
      return true
    }
    if (e.key === 'End') {
      const last = list.length - 1
      setCursor(list[last]!.name)
      vl?.scrollToIndex(last)
      return true
    }
    if (e.key === 'Enter' && idx >= 0) {
      if (e.target instanceof Element && e.target.closest('button, a')) return false
      openEntry(list[idx]!)
      return true
    }
    return false
  })

  const innerSource = createMemo(() => {
    const m = meta()
    if (!m) return undefined
    return createArchiveViewerSource({
      metaRawUrl: m.raw_url,
      metaSign: m.sign,
      archivePass: archivePass(),
      sharePwd: sharePwd(),
      listing: displayedObjs,
      noSeekHint: ta('archive.no_seek'),
    })
  })

  const innerInitial = createMemo(() => {
    const p = previewPath()
    const m = meta()
    if (!p || !m) return undefined
    const name = basename(p)
    const found = displayedObjs().find((item) => !item.is_dir && item.name === name)
    if (!found) return undefined
    const direct = archiveInnerUrl(m.raw_url, m.sign, p, archivePass(), { mode: 'direct', sharePwd: sharePwd() })
    return innerFileData(found, direct)
  })

  const toggleSort = (col: SortKey) => setSort((cur) => nextSort(cur, col))
  const sortArrow = (col: SortKey) => (sort().key === col ? (sort().dir === 'asc' ? ' ▲' : ' ▼') : '')
  const rowHeight = () => (narrow() || isCoarsePointer() ? 44 : 34)

  return (
    <Switch>
      <Match when={stage().kind === 'idle'}>
        <Notice
          icon={<FileIcon kind={fileKind(ctx.data)} size={48} />}
          title={ctx.data.name}
          hint={`${formatSize(ctx.data.size)} · ${ta('archive.preview_hint')}`}
        >
          <Button variant="primary" icon="archive" onClick={() => setStarted(true)}>
            {ta('archive.preview')}
          </Button>
          <Button icon="download" onClick={() => ctx.download()}>
            {t('act.download')}
          </Button>
          <Show when={!ctx.archivePass}>
            <Button icon="link" onClick={() => ctx.copyLink()}>
              {t('act.copyLink')}
            </Button>
          </Show>
        </Notice>
      </Match>

      <Match when={stage().kind === 'loading'}>
        <div class="vw-wait">
          <Spinner />
        </div>
      </Match>

      <Match when={stage().kind === 'password' ? (stage() as Extract<Stage, { kind: 'password' }>) : null}>
        {(st) => (
          <div class="vw-panel vw-arc-pwd">
            <PasswordPrompt
              wrong={st().wrong}
              text={{
                title: ta('archive.password_title'),
                label: ta('archive.password_label'),
                wrong: ta('archive.password_wrong'),
                submit: ta('archive.password_submit'),
              }}
              onSubmit={(pwd) => loadMeta({ pass: pwd, refresh: false, fromPrompt: true, keepDir: innerPath() })}
            />
            <Show when={st().manual}>
              <div class="vw-arc-pwd-cancel">
                <Button onClick={() => setStage({ kind: 'ready' })}>{t('common.cancel')}</Button>
              </div>
            </Show>
          </div>
        )}
      </Match>

      <Match when={stage().kind === 'error' ? (stage() as Extract<Stage, { kind: 'error' }>) : null}>
        {(st) => (
          <Failed
            title={ta('archive.load_failed')}
            hint={st().message}
            download={ctx.download}
            retry={() => void loadMeta({ pass: archivePass(), refresh: false })}
          />
        )}
      </Match>

      <Match when={stage().kind === 'ready'}>
        <div class="vw-panel vw-arc">
          <div class="vw-arc-bar">
            <IconButton icon="up" label={ta('archive.up')} disabled={innerPath() === '/'} onClick={goUp} />
            <nav class="vw-arc-crumbs" aria-label={ta('archive.root')}>
              <button
                type="button"
                class="vw-arc-crumb"
                classList={{ cur: crumbs().length === 0 }}
                onClick={() => void openDir('/')}
              >
                {ta('archive.root')}
              </button>
              <For each={crumbs()}>
                {(c, i) => (
                  <>
                    <span class="vw-arc-sep" aria-hidden="true">/</span>
                    <button
                      type="button"
                      class="vw-arc-crumb"
                      classList={{ cur: i() === crumbs().length - 1 }}
                      onClick={() => void openDir(c.path)}
                    >
                      {c.label}
                    </button>
                  </>
                )}
              </For>
            </nav>
            <div class="vw-arc-controls">
              <div class="vw-arc-filter">
                <Icon name="search" size={14} />
                <input
                  type="search"
                  value={filter()}
                  placeholder={ta('archive.filter')}
                  aria-label={ta('archive.filter')}
                  onInput={(e) => setFilter(e.currentTarget.value)}
                />
              </div>
              <IconButton
                icon="lock"
                label={ta('archive.password_change')}
                onClick={() => setStage({ kind: 'password', wrong: false, manual: true })}
              />
              <IconButton
                icon="refresh"
                label={t('act.refresh')}
                onClick={() => void loadMeta({ pass: archivePass(), refresh: true, keepDir: innerPath() })}
              />
            </div>
          </div>

          <Show when={meta()?.comment?.trim()}>
            {(comment) => (
              <div class="vw-arc-comment">
                <button
                  type="button"
                  class="vw-arc-comment-toggle"
                  aria-expanded={commentOpen()}
                  onClick={() => setCommentOpen((v) => !v)}
                >
                  <Icon name={commentOpen() ? 'chevron-down' : 'chevron-right'} size={13} />
                  <span>{ta('archive.comment')}</span>
                </button>
                <Show when={commentOpen()}>
                  <pre class="vw-arc-comment-body">{comment()}</pre>
                </Show>
              </div>
            )}
          </Show>

          <div class="vw-arc-head" role="row">
            <button type="button" class="vw-arc-col name" onClick={() => toggleSort('name')}>
              {t('col.name')}{sortArrow('name')}
            </button>
            <button type="button" class="vw-arc-col size" onClick={() => toggleSort('size')}>
              {t('col.size')}{sortArrow('size')}
            </button>
            <Show when={!narrow()}>
              <button type="button" class="vw-arc-col date" onClick={() => toggleSort('modified')}>
                {t('col.modified')}{sortArrow('modified')}
              </button>
            </Show>
            <span class="vw-arc-col acts" />
          </div>

          <div ref={listEl} class="vw-arc-list" tabindex="0" role="listbox" aria-label={ctx.data.name}>
            <Switch>
              <Match when={dirBusy()}>
                <div class="vw-arc-state"><Spinner /></div>
              </Match>
              <Match when={dirError()}>
                <div class="vw-arc-state">
                  <span>{dirError()}</span>
                  <Button variant="primary" onClick={() => void openDir(innerPath(), true)}>{t('common.retry')}</Button>
                </div>
              </Match>
              <Match when={displayedObjs().length === 0}>
                <div class="vw-arc-state">{objs().length === 0 ? ta('archive.empty') : ta('archive.no_match')}</div>
              </Match>
              <Match when={displayedObjs().length > 0}>
                <VirtualList
                  count={displayedObjs().length}
                  rowHeight={rowHeight()}
                  ref={(api) => (vl = api)}
                  renderRow={(i) => {
                    const o = () => displayedObjs()[i]
                    return (
                      <Show when={o()}>
                        {(item) => (
                          <div
                            class="vw-arc-row"
                            classList={{ sel: cursor() === item().name }}
                            role="option"
                            aria-selected={cursor() === item().name}
                            style={{ height: `${rowHeight()}px` }}
                            onClick={() => {
                              setCursor(item().name)
                              if (isCoarsePointer()) openEntry(item())
                            }}
                            onDblClick={() => openEntry(item())}
                          >
                            <div class="vw-arc-cell name" title={item().name}>
                              <FileIcon kind={fileKind(item())} size={16} />
                              <span class="vw-arc-name">{item().name}</span>
                            </div>
                            <div class="vw-arc-cell size">{item().is_dir ? '' : formatSize(item().size)}</div>
                            <Show when={!narrow()}>
                              <div class="vw-arc-cell date">{formatDate(item().modified)}</div>
                            </Show>
                            <div class="vw-arc-cell acts" onClick={(e) => e.stopPropagation()} onDblClick={(e) => e.stopPropagation()}>
                              <Show when={!item().is_dir}>
                                <IconButton icon="download" label={t('act.download')} onClick={() => downloadEntry(item())} />
                              </Show>
                              <Show when={canDecompress()}>
                                <IconButton icon="archive" label={ta('archive.extract')} onClick={() => void extractEntry(item())} />
                              </Show>
                            </div>
                          </div>
                        )}
                      </Show>
                    )
                  }}
                />
              </Match>
            </Switch>
          </div>

          <div class="vw-arc-foot">
            <span>{ta('archive.count', { n: displayedObjs().length })}</span>
          </div>
        </div>

        <Show when={previewPath() && innerSource()}>
          <Viewer
            path={previewPath()!}
            initial={innerInitial()}
            writable={false}
            source={innerSource()}
            onSwitch={(next) => setPreviewPath(normalizeInnerPath(next))}
            onClose={() => {
              setPreviewPath(null)
              queueMicrotask(() => listEl?.focus({ preventScroll: true }))
            }}
          />
        </Show>
      </Match>
    </Switch>
  )
}

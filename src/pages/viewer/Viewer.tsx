import { createEffect, createMemo, createSignal, ErrorBoundary, lazy, Match, on, onCleanup, onMount, Show, Suspense, Switch } from 'solid-js'
import { Portal } from 'solid-js/web'
import type { FsGetData, Obj } from '~/api/types'
import { appConfig } from '~/config'
import { t } from '~/i18n'
import { basename, dirname, joinPath } from '~/lib/path'
import { detailsDialog } from '~/pages/files/dialogs/DetailsDialog'
import { copyLines, linkOf, saveLink } from '~/pages/files/fileOps'
import type { LeaveGuard } from '~/pages/files/location'
import { hrefFor } from '~/state/router'
import { setting } from '~/state/session'
import { narrow } from '~/state/viewport'
import { Spinner } from '~/ui/Feedback'
import { Select } from '~/ui/Field'
import { Icon } from '~/ui/Icon'
import { openMenuFrom, openSheet, type MenuItem } from '~/ui/Menu'
import { attachSwipe } from './gestures'
import { inField, inMedia, viewerKey } from './keys'
import { frameUrl, neighbor, openKind, parseIframePreviews, viewKindOf } from './kind'
import { beyond, stepBeyond, unloaded } from './paging'
import { Failed, hintFor, InfoLine, ToolButton, Wait } from './parts'
import { buildViewCtx, fileSource, type ViewerSource } from './source'
import { trapTab, viewerStops } from './trap'

const ImageView = lazy(() => import('./ImageView').then((m) => ({ default: m.ImageView })))
const TextView = lazy(() => import('./TextView').then((m) => ({ default: m.TextView })))
const MarkdownView = lazy(() => import('./MarkdownView').then((m) => ({ default: m.MarkdownView })))
const VideoView = lazy(() => import('./VideoView').then((m) => ({ default: m.VideoView })))
const AliyunVideoView = lazy(() => import('./AliyunVideoView').then((m) => ({ default: m.AliyunVideoView })))
const AudioView = lazy(() => import('./AudioView').then((m) => ({ default: m.AudioView })))
const PdfView = lazy(() => import('./PdfView').then((m) => ({ default: m.PdfView })))
const HtmlView = lazy(() => import('./HtmlView').then((m) => ({ default: m.HtmlView })))
const OfficeView = lazy(() => import('./office/OfficeView').then((m) => ({ default: m.OfficeView })))
const ArchiveView = lazy(() => import('./archive/ArchiveView').then((m) => ({ default: m.ArchiveView })))
const IframeView = lazy(() => import('./IframeView').then((m) => ({ default: m.IframeView })))
const Unsupported = lazy(() => import('./Unsupported').then((m) => ({ default: m.Unsupported })))

const BUILTIN = '-1'
const ALIYUN = -2

export interface ViewerProps {
  path: string
  /** `/fs/get` answer already fetched for `path` (an address opened directly). */
  initial?: FsGetData
  edit?: boolean
  writable: boolean
  /** Data source (defaults to `fileSource()` for the file manager). */
  source?: ViewerSource
  /** Show a neighbour instead (the history entry is replaced); `page`: it is on that page of a paginated folder. */
  onSwitch: (path: string, page?: number) => void
  onClose: (byKey: boolean) => void
  ref?: (api: { canLeave: LeaveGuard }) => void
}

/** Full-window viewer over the file list (spec §9.1): dark top bar, side arrows for neighbours, a line of details. */
export function Viewer(props: ViewerProps) {
  let root!: HTMLDivElement
  let tools!: HTMLDivElement
  let stage!: HTMLDivElement
  const defaultSrc = fileSource()
  const src = () => props.source ?? defaultSrc
  const folder = () => dirname(props.path)
  const [data, setData] = createSignal<FsGetData | null>(null)
  const name = () => basename(props.path) || data()?.name || ''
  const [error, setError] = createSignal('')
  const [attempt, setAttempt] = createSignal(0)
  createEffect(
    on([() => props.path, attempt], ([p]) => {
      setError('')
      if (props.initial) return void setData(props.initial)
      setData(null)
      const ctrl = new AbortController()
      onCleanup(() => ctrl.abort())
      void src().get(p, ctrl.signal).then((r) => {
        if (r.code === 200) setData(r.data)
        else if (r.code !== -1) setError(r.message || t('viewer.load_failed'))
      })
    }),
  )

  const [archiveExts, setArchiveExts] = createSignal<readonly string[] | null>(null)
  createEffect(() => {
    const d = data()
    const s = src()
    if (!d || s.inArchive || !s.archive?.canRead() || archiveExts() !== null) return
    if (viewKindOf(d, []) !== 'none') return
    let cancelled = false
    onCleanup(() => (cancelled = true))
    void import('~/api/archive')
      .then((m) => m.fsArchiveExtensions())
      .then((exts) => {
        if (!cancelled && exts !== null) setArchiveExts(exts)
      })
      .catch(() => {})
  })

  // Suppress third-party iframe previews when an archive password is active so plaintext `pass=` is never leaked.
  const iframes = createMemo(() =>
    data() && !src().archivePass ? parseIframePreviews(setting('iframe_previews'), data()!.name) : [],
  )
  const kind = createMemo(() =>
    data()
      ? openKind(
          viewKindOf(data()!, iframes(), {
            canArchive: !!src().archive?.canRead(),
            inArchive: !!src().inArchive,
            archiveExts: archiveExts(),
          }),
          !!props.edit,
        )
      : null,
  )
  const aliyun = () => kind() === 'video' && !src().inArchive && !!src().videoPreview && /^Aliyundrive(Open)?$/.test(data()?.provider ?? '')
  const [choice, setChoice] = createSignal<{ d: FsGetData; i: number | null } | null>(null)
  const pick = () => {
    const c = choice()
    return c && c.d === data() ? c.i : aliyun() ? ALIYUN : kind() === 'iframe' ? 0 : null
  }
  const frameSrc = () => {
    const d = data()
    const f = pick() === null ? undefined : iframes()[pick()!]
    return d && f ? frameUrl(f.template, { url: d.raw_url, durl: src().link(props.path, d), name: d.name }) : null
  }

  // Neighbours and the counter follow the list underneath: its sort and filter, files only; in a paged folder they go
  // on past the pages loaded so far (see paging.ts).
  const files = createMemo(() => src().listing().filter((o) => !o.is_dir))
  const index = createMemo(() => files().findIndex((o) => o.name === name()))
  const prev = () => neighbor(src().listing(), name(), -1)
  const next = () => neighbor(src().listing(), name(), 1)
  const extra = () => (src().paged ? unloaded(folder()) : { before: 0, after: 0 })
  const canStep = (delta: 1 | -1) => !!(delta > 0 ? next() : prev()) || (src().paged && index() >= 0 && beyond(folder(), delta))
  let alive = true
  onCleanup(() => (alive = false))

  let guard: LeaveGuard | null = null
  let viewKey: ((e: KeyboardEvent, typing: boolean) => boolean) | null = null
  const [viewMore, setViewMore] = createSignal<(() => MenuItem[]) | null>(null)
  let swipeDisabled = false
  const canLeave: LeaveGuard = () => (guard ? guard() : true)
  const leave = async () => {
    const ok = canLeave()
    return ok === true || (await ok)
  }
  // The file a media view asked for with `switchTo(o, true)`: it starts playing when it opens, once.
  let playNext = ''
  // Work out the target before asking: once the viewer has closed (Back while a question is open) its path is gone.
  const go = async (o: Obj | null, play = false) => {
    const to = o && joinPath(folder(), o.name)
    if (!to || !(await leave())) return
    playNext = play ? to : ''
    props.onSwitch(to)
  }
  let stepping = false
  /** ←/→, a side arrow, a swipe: the neighbour, or the first file past the loaded pages (asked about leaving first). */
  const step = async (delta: 1 | -1) => {
    const near = delta > 0 ? next() : prev()
    if (near) return go(near)
    if (!src().paged) return
    const [at, dirNow, nameNow] = [props.path, folder(), name()]
    if (stepping || !canStep(delta) || !(await leave())) return
    stepping = true
    const still = () => alive && props.path === at
    const r = await stepBeyond(dirNow, nameNow, delta, still).finally(() => (stepping = false))
    if (r && still()) props.onSwitch(joinPath(dirNow, r.o.name), r.page)
  }
  const close = async (byKey: boolean) => {
    if (await leave()) props.onClose(byKey)
  }
  const choose = async (v: string) => {
    const d = data()
    if (d && (await leave())) setChoice({ d, i: v === BUILTIN ? null : Number(v) })
  }
  props.ref?.({ canLeave })

  const isTop = () => {
    const vws = document.querySelectorAll('.vw')
    return !vws.length || vws[vws.length - 1] === root
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (!isTop() || e.isComposing) return
    if (src().inArchive) e.stopPropagation()
    const typing = inField(e.target)
    if (viewKey?.(e, typing)) return void e.preventDefault()
    if (e.key === 'Tab') return trapTab(e, root)
    const k = viewerKey(e, typing, inMedia(e.target))
    const delta = k === 'prev' ? -1 : k === 'next' ? 1 : 0
    if (k === 'close') void close(true)
    else if (k === 'leave') root.focus({ preventScroll: true }) // out of the field; the next Esc closes
    else if (delta && canStep(delta)) void step(delta)
    else return // at either end the arrows keep their usual meaning
    e.preventDefault()
  }
  onMount(() => {
    root.focus({ preventScroll: true })
    // A focused control that goes away (a side arrow at either end, 仍要打开, a view replaced by the next file's) leaves
    // focus on the page itself, where Esc and ← → would no longer reach the viewer: take it back.
    const mo = new MutationObserver(() => isTop() && document.activeElement === document.body && root.focus({ preventScroll: true }))
    mo.observe(root, { childList: true, subtree: true })
    onCleanup(() => mo.disconnect())
    // Phones (spec §15): a swipe to the left shows the next file, to the right the previous one.
    onCleanup(attachSwipe(stage, (d) => !swipeDisabled && void step(d === 'left' ? 1 : -1)))
  })

  // Plain values: a view's late callbacks must never read the path of a viewer that has closed.
  const ctxFor = (d: FsGetData) => {
    const path = props.path
    const autoplay = playNext === path
    playNext = ''
    return buildViewCtx({
      source: src(), path, data: d, writable: () => props.writable, edit: !!props.edit, tools,
      setGuard: (fn) => (guard = fn), onKey: (fn) => (viewKey = fn), setMore: (fn) => setViewMore(() => fn),
      setSwipeDisabled: (v) => (swipeDisabled = v), iframes: iframes(),
      showIframe: (i) => void choose(String(i)), switchTo: (o, play) => void go(o, play), autoplay,
    })
  }

  // The listing's copy is fresher than `data` after a save (size, modified).
  const info = () => src().listed(props.path) ?? data()
  const canCopyLink = () => !src().archivePass
  const copy = () => {
    if (!canCopyLink()) return
    void copyLines([src().link(props.path, data()!)])
  }
  const download = () => saveLink(src().link(props.path, data()!), data()!.name)
  const moreItems = (): MenuItem[] => {
    const d = data()
    const s = src()
    // The details dialog is its own root and outlives the viewer (Back closes both): it gets plain values.
    const dirNow = folder()
    const tabHref = frameSrc() ?? (s.href ? s.href(props.path) : hrefFor(appConfig.basePath, props.path))
    const extraItems = viewMore()?.() ?? []
    const base: MenuItem[] = [
      // A phone's bar keeps its room for the name: copy and download move in here (spec §15).
      ...(d && narrow()
        ? [
            ...(canCopyLink() ? [{ id: 'link', label: t('act.copyLink'), icon: 'link' as const, onSelect: copy }] : []),
            { id: 'download', label: t('act.download'), icon: 'download' as const, onSelect: download },
          ]
        : []),
      ...(d && s.details ? [{ id: 'details', label: t('act.details'), icon: 'info' as const, onSelect: () => void detailsDialog({ dir: dirNow, name: d.name, linkOf: (sign) => linkOf(dirNow, { name: d.name, sign }) }) }] : []),
      ...(s.openInTab !== false && !s.inArchive
        ? [{ id: 'tab', label: t('act.openNewTab'), icon: 'external' as const, onSelect: () => void window.open(tabHref, '_blank', 'noopener') }]
        : []),
      // ...and so does the choice of previewer.
      ...(narrow() && selectOpts().length > 1
        ? [{ separator: true } as const, ...selectOpts().map((o) => ({ id: `pv-${o.value}`, label: o.label, checked: picked() === o.value, radio: true, onSelect: () => void choose(o.value) }))]
        : []),
    ]
    return extraItems.length ? [...base, ...(base.length ? [{ separator: true } as const] : []), ...extraItems] : base
  }
  const more = (e: MouseEvent & { currentTarget: HTMLElement }) => {
    const items = moreItems()
    if (!items.length) return
    if (narrow()) openSheet(items, t('tool.more'), e.currentTarget)
    else openMenuFrom(e, items)
  }
  const picked = () => (pick() === null ? BUILTIN : String(pick()))
  const selectOpts = () => [
    ...(aliyun() ? [{ value: String(ALIYUN), label: t('viewer.aliyun') }] : []),
    ...(kind() === 'iframe' ? [] : [{ value: BUILTIN, label: t('viewer.builtin') }]),
    ...iframes().map((f, i) => ({ value: String(i), label: t('viewer.preview_with', { name: f.name }) })),
  ]

  return (
    <Portal>
      <div ref={root} class="vw" classList={{ 'vw-nested': !!src().inArchive }} role="dialog" aria-modal="true" aria-label={t('viewer.title')} tabindex="-1" onKeyDown={onKeyDown}>
        <div class="vw-bar">
          {/* Read out when ←/→ (or a swipe) shows another file: its name and where it is in the folder. */}
          <div class="vw-title" aria-live="polite" aria-atomic="true">
            <span class="vw-name" title={name()}>{name()}</span>
            <Show when={index() >= 0}>
              <span class="vw-ix">{extra().before + index() + 1} / {extra().before + files().length + extra().after}</span>
            </Show>
          </div>
          <div class="vw-acts">
            <Show when={!narrow()}>
              <Show when={canCopyLink()}>
                <ToolButton icon="link" label={t('act.copyLink')} text disabled={!data()} onClick={copy} />
              </Show>
              <ToolButton icon="download" label={t('act.download')} text disabled={!data()} onClick={download} />
            </Show>
            <div ref={tools} class="vw-tools" />
            <Show when={selectOpts().length > 1 && !narrow()}>
              <Select aria-label={t('viewer.preview_by')} value={picked()} options={selectOpts()} onChange={(v) => void choose(v)} />
            </Show>
            <Show when={moreItems().length > 0}>
              <ToolButton icon="more" label={t('tool.more')} menu onClick={more} />
            </Show>
          </div>
          <button type="button" class="vw-btn ico vw-x" title={t('common.close')} aria-label={t('common.close')} onClick={() => void close(false)}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <div ref={stage} class="vw-stage">
          <Show when={data()} keyed fallback={<Wait error={error()} retry={() => setAttempt((n) => n + 1)} />}>
            {(d) => {
              const ctx = ctxFor(d)
              return (
                // A view whose code cannot be loaded (or that breaks) leaves the rest of the viewer working.
                <ErrorBoundary fallback={(err) => <Failed title={t('viewer.preview_failed')} hint={hintFor(err)} download={ctx.download} />}>
                  <Suspense fallback={<div class="vw-wait"><Spinner /></div>}>
                    <Switch fallback={<Unsupported ctx={ctx} />}>
                      <Match when={pick() === ALIYUN}>
                        <AliyunVideoView ctx={ctx} />
                      </Match>
                      <Match when={pick() !== null}>
                        <IframeView src={frameSrc()} title={d.name} />
                      </Match>
                      <Match when={kind() === 'image'}>
                        <ImageView ctx={ctx} />
                      </Match>
                      <Match when={kind() === 'video'}>
                        <VideoView ctx={ctx} />
                      </Match>
                      <Match when={kind() === 'audio'}>
                        <AudioView ctx={ctx} />
                      </Match>
                      <Match when={kind() === 'text'}>
                        <TextView ctx={ctx} />
                      </Match>
                      <Match when={kind() === 'markdown'}>
                        <MarkdownView ctx={ctx} />
                      </Match>
                      <Match when={kind() === 'html'}>
                        <HtmlView ctx={ctx} />
                      </Match>
                      <Match when={kind() === 'office'}>
                        <OfficeView ctx={ctx} />
                      </Match>
                      <Match when={kind() === 'pdf'}>
                        <PdfView ctx={ctx} />
                      </Match>
                      <Match when={kind() === 'archive'}>
                        <ArchiveView ctx={ctx} />
                      </Match>
                    </Switch>
                  </Suspense>
                </ErrorBoundary>
              )
            }}
          </Show>
          <Show when={canStep(-1)}>
            <button type="button" class="vw-nav prev" title={t('viewer.prev')} aria-label={t('viewer.prev')} onClick={() => void step(-1)}>
              <Icon name="back" size={20} />
            </button>
          </Show>
          <Show when={canStep(1)}>
            <button type="button" class="vw-nav next" title={t('viewer.next')} aria-label={t('viewer.next')} onClick={() => void step(1)}>
              <Icon name="forward" size={20} />
            </button>
          </Show>
        </div>
        <span class="vw-sentinel" tabindex="0" aria-hidden="true" onFocus={() => (viewerStops(root)[0] ?? root).focus({ preventScroll: true })} />
        <InfoLine o={info()} />
      </div>
    </Portal>
  )
}

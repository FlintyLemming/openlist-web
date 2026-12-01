import { createEffect, createMemo, createSignal, ErrorBoundary, lazy, Match, on, onCleanup, onMount, Show, Suspense, Switch } from 'solid-js'
import { Portal } from 'solid-js/web'
import { fsGet } from '~/api/fs'
import type { FsGetData, Obj } from '~/api/types'
import { appConfig } from '~/config'
import { t, type DictKey } from '~/i18n'
import { typeLabel } from '~/lib/filetype'
import { formatDate, formatSize } from '~/lib/format'
import { basename, dirname, joinPath } from '~/lib/path'
import { detailsDialog } from '~/pages/files/dialogs/DetailsDialog'
import { copyLines, linkOf, saveLink } from '~/pages/files/fileOps'
import type { LeaveGuard } from '~/pages/files/location'
import { dir, storedPasswordFor } from '~/state/files'
import { hrefFor } from '~/state/router'
import { visibleObjs } from '~/state/selection'
import { setting } from '~/state/session'
import { narrow } from '~/state/viewport'
import { Spinner } from '~/ui/Feedback'
import { Select } from '~/ui/Field'
import { Icon } from '~/ui/Icon'
import { openMenu } from '~/ui/Menu'
import { fetchBytes, type ViewCtx } from './context'
import { attachSwipe } from './gestures'
import { inField, inMedia, viewerKey } from './keys'
import { frameUrl, neighbor, openKind, parseIframePreviews, viewKindOf } from './kind'
import { Failed, ToolButton, Wait } from './parts'

const ImageView = lazy(() => import('./ImageView').then((m) => ({ default: m.ImageView })))
const TextView = lazy(() => import('./TextView').then((m) => ({ default: m.TextView })))
const MarkdownView = lazy(() => import('./MarkdownView').then((m) => ({ default: m.MarkdownView })))
const VideoView = lazy(() => import('./VideoView').then((m) => ({ default: m.VideoView })))
const AudioView = lazy(() => import('./AudioView').then((m) => ({ default: m.AudioView })))
const PdfView = lazy(() => import('./PdfView').then((m) => ({ default: m.PdfView })))
const IframeView = lazy(() => import('./IframeView').then((m) => ({ default: m.IframeView })))
const Unsupported = lazy(() => import('./Unsupported').then((m) => ({ default: m.Unsupported })))

const FOCUSABLE = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea, iframe, video[controls], audio[controls], [tabindex]:not([tabindex="-1"])'
const BUILTIN = '-1'

/** A view whose code would not load or that broke: the error goes to the console, the user gets advice in their language. */
function hintFor(err: unknown): string {
  console.error(err)
  return t('viewer.failed_hint')
}

export interface ViewerProps {
  path: string
  /** `/fs/get` answer already fetched for `path` (an address opened directly). */
  initial?: FsGetData
  edit?: boolean
  writable: boolean
  /** Show a neighbour instead (the history entry is replaced). */
  onSwitch: (path: string) => void
  onClose: (byKey: boolean) => void
  ref?: (api: { canLeave: LeaveGuard }) => void
}

/** Full-window viewer over the file list (spec §9.1): dark top bar, side arrows for neighbours, a line of details. */
export function Viewer(props: ViewerProps) {
  let root!: HTMLDivElement
  let tools!: HTMLDivElement
  let stage!: HTMLDivElement
  const name = () => basename(props.path)
  const folder = () => dirname(props.path)
  const [data, setData] = createSignal<FsGetData | null>(null)
  const [error, setError] = createSignal('')
  const [attempt, setAttempt] = createSignal(0)
  createEffect(
    on([() => props.path, attempt], ([p]) => {
      setError('')
      if (props.initial) return void setData(props.initial)
      setData(null)
      const ctrl = new AbortController()
      onCleanup(() => ctrl.abort())
      void fsGet(p, storedPasswordFor(p), ctrl.signal).then((r) => {
        if (r.code === 200) setData(r.data)
        else if (r.code !== -1) setError(r.message || t('viewer.load_failed'))
      })
    }),
  )

  const iframes = createMemo(() => (data() ? parseIframePreviews(setting('iframe_previews'), data()!.name) : []))
  const kind = createMemo(() => (data() ? openKind(viewKindOf(data()!, iframes()), !!props.edit) : null))
  // The custom preview on screen (null: the built-in view). A choice holds for the file it was made on.
  const [choice, setChoice] = createSignal<{ d: FsGetData; i: number | null } | null>(null)
  const pick = () => {
    const c = choice()
    return c && c.d === data() ? c.i : kind() === 'iframe' ? 0 : null
  }
  const frameSrc = () => {
    const d = data()
    const f = pick() === null ? undefined : iframes()[pick()!]
    return d && f ? frameUrl(f.template, { url: d.raw_url, durl: linkOf(folder(), d), name: d.name }) : null
  }

  // Neighbours and the counter follow the list underneath: its sort and filter, files only.
  const files = createMemo(() => visibleObjs().filter((o) => !o.is_dir))
  const index = createMemo(() => files().findIndex((o) => o.name === name()))
  const prev = () => neighbor(visibleObjs(), name(), -1)
  const next = () => neighbor(visibleObjs(), name(), 1)

  let guard: LeaveGuard | null = null
  let viewKey: ((e: KeyboardEvent, typing: boolean) => boolean) | null = null
  const canLeave: LeaveGuard = () => (guard ? guard() : true)
  const leave = async () => {
    const ok = canLeave()
    return ok === true || (await ok)
  }
  // The file a media view asked for with `switchTo(o, true)`: it starts playing when it opens, once.
  let playNext = ''
  const go = async (o: Obj | null, play = false) => {
    if (!o || !(await leave())) return
    playNext = play ? joinPath(folder(), o.name) : ''
    props.onSwitch(joinPath(folder(), o.name))
  }
  const close = async (byKey: boolean) => {
    if (await leave()) props.onClose(byKey)
  }
  const choose = async (v: string) => {
    const d = data()
    if (d && (await leave())) setChoice({ d, i: v === BUILTIN ? null : Number(v) })
  }
  props.ref?.({ canLeave })

  const stops = () => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.classList.contains('vw-sentinel') && el.getClientRects().length > 0)
  // Keep Tab inside the viewer, as a dialog does: the list underneath is out of reach.
  const trapTab = (e: KeyboardEvent) => {
    const items = stops()
    const first = items[0]
    const last = items[items.length - 1]
    if (!first || !last) return e.preventDefault()
    if (e.shiftKey && (document.activeElement === first || document.activeElement === root)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      // A player or a frame takes Tab through its own controls while it stays the active element: leave it to the
      // browser, and the sentinel at the end of the dialog brings the focus back to the first control.
      if (last instanceof HTMLMediaElement || last instanceof HTMLIFrameElement) return
      e.preventDefault()
      first.focus()
    }
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.isComposing) return
    const typing = inField(e.target)
    if (viewKey?.(e, typing)) return void e.preventDefault()
    if (e.key === 'Tab') return trapTab(e)
    const k = viewerKey(e, typing, inMedia(e.target))
    const to = k === 'prev' ? prev() : k === 'next' ? next() : null
    if (k === 'close') void close(true)
    else if (k === 'leave') root.focus({ preventScroll: true }) // out of the field; the next Esc closes
    else if (to) void go(to)
    else return // at either end the arrows keep their usual meaning
    e.preventDefault()
  }
  onMount(() => {
    root.focus({ preventScroll: true })
    // A focused control that goes away (a side arrow at either end, 仍要打开, a view replaced by the next file's) leaves
    // focus on the page itself, where Esc and ← → would no longer reach the viewer: take it back.
    const mo = new MutationObserver(() => document.activeElement === document.body && root.focus({ preventScroll: true }))
    mo.observe(root, { childList: true, subtree: true })
    onCleanup(() => mo.disconnect())
    // Phones (spec §15): a swipe to the left shows the next file, to the right the previous one.
    onCleanup(attachSwipe(stage, (d) => void go(d === 'left' ? next() : prev())))
  })

  const ctxFor = (d: FsGetData): ViewCtx => {
    const autoplay = playNext === props.path
    playNext = ''
    return {
      path: props.path,
      folder: folder(),
      data: d,
      writable: () => props.writable,
      edit: !!props.edit,
      tools,
      bytes: (signal) => fetchBytes(props.path, d.sign, signal),
      link: linkOf(folder(), d),
      download: () => saveLink(linkOf(folder(), d), d.name),
      copyLink: () => void copyLines([linkOf(folder(), d)]),
      setGuard: (fn) => (guard = fn),
      onKey: (fn) => (viewKey = fn),
      iframes: iframes(),
      showIframe: (i) => void choose(String(i)),
      listing: () => visibleObjs(),
      switchTo: (o, play) => void go(o, play),
      autoplay,
    }
  }

  // The listing's copy is fresher than `data` after a save (size, modified).
  const info = () => {
    const l = dir.data()
    return (l?.path === folder() ? l.allObjs.find((o) => o.name === name()) : undefined) ?? data()
  }
  const copy = () => void copyLines([linkOf(folder(), data()!)])
  const download = () => saveLink(linkOf(folder(), data()!), data()!.name)
  const more = (e: MouseEvent & { currentTarget: HTMLElement }) => {
    const d = data()
    openMenu(e.currentTarget.getBoundingClientRect(), [
      // A phone's bar keeps its room for the name: copy and download move in here (spec §15).
      ...(d && narrow() ? [{ id: 'link', label: t('act.copyLink'), icon: 'link' as const, onSelect: copy }, { id: 'download', label: t('act.download'), icon: 'download' as const, onSelect: download }] : []),
      ...(d ? [{ id: 'details', label: t('act.details'), icon: 'info' as const, onSelect: () => void detailsDialog({ dir: folder(), name: d.name, linkOf: (sign) => linkOf(folder(), { name: d.name, sign }) }) }] : []),
      { id: 'tab', label: t('act.openNewTab'), icon: 'external', onSelect: () => void window.open(frameSrc() ?? hrefFor(appConfig.basePath, props.path), '_blank', 'noopener') },
    ])
  }
  const selectOpts = () => [
    ...(kind() === 'iframe' ? [] : [{ value: BUILTIN, label: t('viewer.builtin') }]),
    ...iframes().map((f, i) => ({ value: String(i), label: t('viewer.preview_with', { name: f.name }) })),
  ]

  return (
    <Portal>
      <div ref={root} class="vw" role="dialog" aria-modal="true" aria-label={t('viewer.title')} tabindex="-1" onKeyDown={onKeyDown}>
        <div class="vw-bar">
          <div class="vw-title">
            <span class="vw-name" title={name()}>{name()}</span>
            <Show when={index() >= 0}>
              <span class="vw-ix">{index() + 1} / {files().length}</span>
            </Show>
          </div>
          <div class="vw-acts">
            <Show when={!narrow()}>
              <ToolButton icon="link" label={t('act.copyLink')} text disabled={!data()} onClick={copy} />
              <ToolButton icon="download" label={t('act.download')} text disabled={!data()} onClick={download} />
            </Show>
            <div ref={tools} class="vw-tools" />
            <Show when={kind() === 'iframe' ? iframes().length > 1 : iframes().length > 0}>
              <Select value={pick() === null ? BUILTIN : String(pick())} options={selectOpts()} onChange={(v) => void choose(v)} />
            </Show>
            <ToolButton icon="more" label={t('tool.more')} onClick={more} />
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
                      <Match when={kind() === 'pdf'}>
                        <PdfView ctx={ctx} />
                      </Match>
                    </Switch>
                  </Suspense>
                </ErrorBoundary>
              )
            }}
          </Show>
          <Show when={prev()}>
            <button type="button" class="vw-nav prev" title={t('viewer.prev')} aria-label={t('viewer.prev')} onClick={() => void go(prev())}>
              <Icon name="back" size={20} />
            </button>
          </Show>
          <Show when={next()}>
            <button type="button" class="vw-nav next" title={t('viewer.next')} aria-label={t('viewer.next')} onClick={() => void go(next())}>
              <Icon name="forward" size={20} />
            </button>
          </Show>
        </div>
        <span class="vw-sentinel" tabindex="0" aria-hidden="true" onFocus={() => (stops()[0] ?? root).focus({ preventScroll: true })} />
        <div class="vw-info">
          <Show when={info()}>
            {(o) => (
              <>
                <b>{formatSize(o().size)}</b>
                <span>{typeLabel(o(), (k) => t(k as DictKey))}</span>
                <span>{formatDate(o().modified)}</span>
              </>
            )}
          </Show>
        </div>
      </div>
    </Portal>
  )
}

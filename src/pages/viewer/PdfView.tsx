import { createEffect, createSignal, Match, on, onCleanup, Show, Switch } from 'solid-js'
import { t } from '~/i18n'
import { formatSize } from '~/lib/format'
import { Button } from '~/ui/Button'
import { Spinner } from '~/ui/Feedback'
import type { ViewCtx } from './context'
import { bytesOrDirect, DirectBlocked } from './direct'
import { webPage } from './kind'
import { Failed, Notice } from './parts'

/** How long the storage's own link gets to show something in the frame. */
export const PDF_WAIT_MS = 8000
/** Inner-archive PDFs larger than this ask before buffering into a Blob URL (prevents mobile OOM). */
export const BIG_ARCHIVE_PDF = 24 * 1024 * 1024

/**
 * A PDF in the browser's own reader (spec §9.2). OpenList sends every file as an attachment, which a frame would
 * download instead of showing, so the bytes come through `/p` and are framed as a PDF blob. When the proxy refuses
 * (403: storages that only hand out direct links), they come from the storage's link; a storage that does not let pages
 * read it has the link framed instead, and if nothing has loaded after 8 seconds the storage is taken not to support
 * online preview and a download is offered. Any other failure (a 5xx,
 * the network) is said as such, with a retry: the storage link would only download the file.
 */
export function PdfView(props: { ctx: ViewCtx }) {
  const ctx = props.ctx
  const [agreed, setAgreed] = createSignal(!ctx.inArchive || ctx.data.size <= BIG_ARCHIVE_PDF)
  const [blob, setBlob] = createSignal<string | null>(null)
  const [direct, setDirect] = createSignal(false)
  const [loaded, setLoaded] = createSignal(false)
  const [stuck, setStuck] = createSignal(false)
  const [failed, setFailed] = createSignal(false)
  const [attempt, setAttempt] = createSignal(0)

  createEffect(
    on([attempt, agreed], ([, ok]) => {
      if (!ok) return
      const ctrl = new AbortController()
      let url = ''
      onCleanup(() => {
        ctrl.abort()
        if (url) URL.revokeObjectURL(url)
      })
      setFailed(false)
      bytesOrDirect(ctx, ctrl.signal).then(
        (b) => {
          if (ctrl.signal.aborted) return // closed meanwhile: an object URL made now would never be given back
          // The type is ours, never the server's, so the frame can only ever hold a PDF.
          url = URL.createObjectURL(new Blob([b], { type: 'application/pdf' }))
          setBlob(url)
        },
        (e: unknown) => {
          if (ctrl.signal.aborted) return
          if (e instanceof DirectBlocked) setDirect(true)
          else setFailed(true)
        },
      )
    }),
  )
  // The storage's link is framed only if it is a web page (as for custom previews): no link at all, or any other kind,
  // goes straight to the download.
  const storageLink = ctx.data.raw_url && webPage(ctx.data.raw_url) ? ctx.data.raw_url : ''
  createEffect(() => {
    if (!direct()) return
    if (!storageLink) return void setStuck(true)
    const timer = setTimeout(() => !loaded() && setStuck(true), PDF_WAIT_MS)
    onCleanup(() => clearTimeout(timer))
  })
  const src = () => blob() ?? (direct() ? storageLink || null : null)

  return (
    <Show
      when={agreed()}
      fallback={
        <Notice title={t('viewer.big', { size: formatSize(ctx.data.size) })}>
          <Button icon="download" onClick={() => ctx.download()}>{t('act.download')}</Button>
          <Button variant="primary" onClick={() => setAgreed(true)}>{t('viewer.open_anyway')}</Button>
        </Notice>
      }
    >
      <Switch fallback={<div class="vw-wait"><Spinner /></div>}>
        <Match when={stuck()}>
          <Failed title={t('viewer.pdf_unsupported')} download={ctx.download} />
        </Match>
        <Match when={failed()}>
          <Failed title={t('viewer.read_failed')} download={ctx.download} retry={() => setAttempt((n) => n + 1)} />
        </Match>
        <Match when={src()}>
          {(s) => (
            <div class="vw-panel">
              <iframe class="vw-frame" src={s()} title={ctx.data.name} onLoad={() => setLoaded(true)} />
            </div>
          )}
        </Match>
      </Switch>
    </Show>
  )
}

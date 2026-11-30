import { createEffect, createSignal, onCleanup, onMount, Show } from 'solid-js'
import { t } from '~/i18n'
import { Spinner } from '~/ui/Feedback'
import type { ViewCtx } from './context'
import { Failed } from './parts'

/** How long the storage's own link gets to show something in the frame. */
export const PDF_WAIT_MS = 8000

/**
 * A PDF in the browser's own reader (spec §9.2). OpenList sends every file as an attachment, which a frame would
 * download instead of showing, so the bytes come through `/p` and are framed as a PDF blob. When the proxy refuses
 * (storages that only hand out direct links), the storage's link is framed instead; if nothing has loaded after
 * 8 seconds the storage is taken not to support online preview and a download is offered.
 */
export function PdfView(props: { ctx: ViewCtx }) {
  const ctx = props.ctx
  const [blob, setBlob] = createSignal<string | null>(null)
  const [direct, setDirect] = createSignal(false)
  const [loaded, setLoaded] = createSignal(false)
  const [stuck, setStuck] = createSignal(false)

  onMount(() => {
    const ctrl = new AbortController()
    let url = ''
    onCleanup(() => {
      ctrl.abort()
      if (url) URL.revokeObjectURL(url)
    })
    ctx.bytes(ctrl.signal).then(
      (b) => {
        if (ctrl.signal.aborted) return // closed meanwhile: an object URL made now would never be given back
        // The type is ours, never the server's, so the frame can only ever hold a PDF.
        url = URL.createObjectURL(new Blob([b], { type: 'application/pdf' }))
        setBlob(url)
      },
      () => !ctrl.signal.aborted && setDirect(true),
    )
  })
  createEffect(() => {
    if (!direct()) return
    if (!ctx.data.raw_url) return void setStuck(true)
    const timer = setTimeout(() => !loaded() && setStuck(true), PDF_WAIT_MS)
    onCleanup(() => clearTimeout(timer))
  })
  const src = () => blob() ?? (direct() ? ctx.data.raw_url : null)

  return (
    <Show when={!stuck()} fallback={<Failed title={t('viewer.pdf_unsupported')} download={ctx.download} />}>
      <Show when={src()} fallback={<div class="vw-wait"><Spinner /></div>}>
        {(s) => (
          <div class="vw-panel">
            <iframe class="vw-frame" src={s()} title={ctx.data.name} onLoad={() => setLoaded(true)} />
          </div>
        )}
      </Show>
    </Show>
  )
}

import { createEffect, createMemo, createSignal, on, onCleanup, Show, type JSX } from 'solid-js'
import { fsPutText } from '~/api/fs'
import { t } from '~/i18n'
import { decodeBytes, ENCODINGS } from '~/lib/encoding'
import { formatSize } from '~/lib/format'
import { failed, refreshDirs } from '~/pages/files/ops'
import { storedPasswordFor } from '~/state/files'
import { setUnsavedWork } from '~/state/session'
import { narrow } from '~/state/viewport'
import { Button } from '~/ui/Button'
import { confirmDialog } from '~/ui/Dialog'
import { Spinner } from '~/ui/Feedback'
import { Select } from '~/ui/Field'
import { toast } from '~/ui/Toast'
import type { ViewCtx } from './context'
import { Failed, Notice, ToolButton, Tools } from './parts'

/** Larger files are only read after the user agrees (spec §9.2). */
export const BIG_TEXT = 2 * 1024 * 1024

const nameOf = (enc: string) => ENCODINGS.find((e) => e.value === enc)?.label ?? enc
const discard = () => confirmDialog({ title: t('viewer.unsaved_title'), message: t('viewer.unsaved_msg'), okText: t('viewer.discard'), danger: true })

/**
 * Text in a monospace editor (spec §9.2): read as UTF-8, or GB18030 when that fails, or the encoding picked in the top
 * bar; editable with the write permission and saved with Ctrl/⌘+S. Unsaved edits are guarded against leaving.
 * With `render` the text is first shown rendered (Markdown) and 编辑 switches to the editor. `page`: the rendering is a
 * whole page that fills the panel, and its source can be seen without the write permission too (HTML).
 */
export function TextView(props: { ctx: ViewCtx; render?: (text: string) => JSX.Element; page?: boolean }) {
  const ctx = props.ctx
  let area: HTMLTextAreaElement | undefined
  let bytes = new ArrayBuffer(0)
  const [agreed, setAgreed] = createSignal(ctx.data.size <= BIG_TEXT)
  const [status, setStatus] = createSignal<'loading' | 'ready' | 'failed'>('loading')
  const [encoding, setEncoding] = createSignal('utf-8')
  const [text, setText] = createSignal('')
  const [saved, setSaved] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const [editing, setEditing] = createSignal(!props.render || ctx.edit)
  const dirty = createMemo(() => text() !== saved())

  /** New content from the file (load, another encoding, a save). */
  const show = (s: string) => {
    setText(s)
    setSaved(s)
    if (area) area.value = s
  }
  const read = (enc?: string) => {
    const r = decodeBytes(bytes, enc)
    setEncoding(r.encoding)
    show(r.text)
  }

  // Read once agreed. Only that is tracked: what building the request reads (token, base path) must never read the file
  // again over unsaved edits; another encoding re-decodes the bytes already here.
  createEffect(
    on(agreed, (ok) => {
      if (!ok) return
      const ctrl = new AbortController()
      onCleanup(() => ctrl.abort())
      ctx.bytes(ctrl.signal).then(
        (b) => {
          bytes = b
          read()
          setStatus('ready')
          if (ctx.edit) area?.focus()
        },
        () => !ctrl.signal.aborted && setStatus('failed'),
      )
    }),
  )

  const reread = async (enc: string) => {
    if (dirty() && !(await discard())) return
    read(enc)
  }

  let utf8Agreed = false
  const save = async () => {
    if (!ctx.writable() || busy() || !dirty() || status() !== 'ready') return
    // Only UTF-8 can be written back: say so before a file read in another encoding changes.
    if (encoding() !== 'utf-8' && !utf8Agreed) {
      const msg = t('viewer.to_utf8_msg', { enc: nameOf(encoding()) })
      if (!(await confirmDialog({ title: t('viewer.to_utf8_title'), message: msg, okText: t('viewer.save') }))) return
      utf8Agreed = true
    }
    const body = text()
    setBusy(true)
    const r = await fsPutText(ctx.path, body, { overwrite: true, password: storedPasswordFor(ctx.path) })
    setBusy(false)
    if (failed(r)) return
    bytes = new TextEncoder().encode(body).buffer
    setEncoding('utf-8')
    setSaved(body) // typing during the save keeps the rest unsaved
    toast.success(t('viewer.saved'))
    void refreshDirs([ctx.folder]) // size and date in the list
  }

  ctx.onKey((e) => {
    // e.code covers keyboard layouts whose S key types another letter.
    if (!(e.ctrlKey || e.metaKey) || e.altKey || (e.key.toLowerCase() !== 's' && e.code !== 'KeyS')) return false
    void save() // the browser's own "save page" never opens over the viewer
    return true
  })
  ctx.setGuard(() => {
    if (!dirty()) return true
    return discard().then((ok) => {
      if (ok) setSaved(text()) // the edits are given up: nothing left to ask about on the way out
      return ok
    })
  })
  ctx.setMore?.(() =>
    narrow() && agreed() && status() !== 'failed'
      ? ENCODINGS.map((enc) => ({
          id: `enc-${enc.value}`,
          label: `${t('viewer.encoding')}: ${enc.label}`,
          checked: encoding() === enc.value,
          radio: true,
          disabled: status() !== 'ready',
          onSelect: () => void reread(enc.value),
        }))
      : [],
  )
  // A session that ends meanwhile must not take the edits with it (a 401 keeps the page while this is set).
  createEffect(() => setUnsavedWork(dirty()))
  onCleanup(() => {
    ctx.onKey(null)
    ctx.setGuard(null)
    ctx.setMore?.(null)
    setUnsavedWork(false)
  })
  // Reloading or closing the tab with unsaved edits asks first.
  createEffect(() => {
    if (!dirty()) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true // older Chromium needs it
    }
    window.addEventListener('beforeunload', warn)
    onCleanup(() => window.removeEventListener('beforeunload', warn))
  })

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
      {/* Never an empty editor that looks like an empty file (controller ruling). */}
      <Show when={status() !== 'failed'} fallback={<Failed title={t('viewer.read_failed')} download={ctx.download} />}>
        <Tools at={ctx.tools}>
          <Show when={props.render && (props.page || ctx.writable() || editing())}>
            <ToolButton
              icon={editing() ? (props.page ? 'eye' : 'list') : props.page ? 'code' : 'edit'}
              label={editing() ? t('viewer.preview') : t(props.page ? 'viewer.source' : 'viewer.edit')}
              text
              onClick={() => setEditing(!editing())}
            />
          </Show>
          <Show when={!narrow()}>
            <span class="vw-enc" title={t('viewer.encoding')}>
              <Select aria-label={t('viewer.encoding')} value={encoding()} options={ENCODINGS.map((e) => ({ value: e.value, label: e.label }))} disabled={status() !== 'ready'} onChange={(v) => void reread(v)} />
            </span>
          </Show>
          <Show when={ctx.writable() && editing()}>
            <ToolButton icon="check" label={t('viewer.save')} text disabled={!dirty() || busy()} onClick={() => void save()} />
          </Show>
        </Tools>
        <div class="vw-panel">
          <Show when={status() === 'ready'} fallback={<div class="vw-wait"><Spinner /></div>}>
            {/* The editor stays mounted while the rendering is shown, so unsaved edits survive the switch. */}
            <textarea
              ref={(el) => {
                area = el
                el.value = text()
              }}
              class="vw-text"
              classList={{ hide: !editing() }}
              aria-label={ctx.data.name}
              readOnly={!ctx.writable()}
              spellcheck={false}
              onInput={(e) => setText(e.currentTarget.value)}
            />
            <Show when={props.render && !editing()}>
              <Show when={!props.page} fallback={props.render!(text())}>
                <div class="vw-doc">{props.render!(text())}</div>
              </Show>
            </Show>
          </Show>
        </div>
      </Show>
    </Show>
  )
}

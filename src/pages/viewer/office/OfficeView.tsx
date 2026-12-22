import { createEffect, createSignal, For, Match, on, onCleanup, Show, Switch } from 'solid-js'
import { t } from '~/i18n'
import { formatSize } from '~/lib/format'
import { Button } from '~/ui/Button'
import { Spinner } from '~/ui/Feedback'
import type { ViewCtx } from '../context'
import { bytesOrDirect, DirectBlocked } from '../direct'
import { officeKind } from '../kind'
import { hintFor, Notice } from '../parts'
import { DOC_PAGE, docSandbox, guardLinks } from './frame'
import { SheetTable, type Sheet } from './SheetTable'
import { TooBig } from './zip'

/** Larger documents are only read after the user agrees: they are unpacked and laid out in this tab. */
export const BIG_OFFICE = 20 * 1024 * 1024

type State = 'loading' | 'ready' | 'unread' | 'blocked' | 'code' | 'broken'

/**
 * Word, Excel and PowerPoint files drawn in the browser, so they also open on a private network where the online
 * previewers cannot fetch the file. Those stay on offer in the top bar, and here when the file cannot be shown. Each
 * library is only loaded for its own kind of file.
 */
export function OfficeView(props: { ctx: ViewCtx }) {
  const ctx = props.ctx
  const kind = officeKind(ctx.data.name)
  const [agreed, setAgreed] = createSignal(ctx.data.size <= BIG_OFFICE)
  const [attempt, setAttempt] = createSignal(0)
  const [state, setState] = createSignal<State>('loading')
  const [hint, setHint] = createSignal('')
  const [sheets, setSheets] = createSignal<Sheet[] | null>(null)
  const [page, setPage] = createSignal<Document | null>(null)

  createEffect(
    on([agreed, attempt, page], ([ok, , doc]) => {
      if (!ok || (kind !== 'sheet' && !doc)) return
      const ctrl = new AbortController()
      const { signal } = ctrl
      const undo: (() => void)[] = []
      onCleanup(() => {
        ctrl.abort()
        for (const f of undo) f()
      })
      /** Runs `step`; when it fails says why, unless the view has gone on meanwhile. */
      const tryTo = async <T,>(step: () => T | Promise<T>, why: (e: unknown) => State): Promise<{ v: T } | null> => {
        try {
          const v = await step()
          return signal.aborted ? null : { v }
        } catch (e) {
          if (signal.aborted) return null
          const s = why(e)
          setHint(s === 'code' ? hintFor(e) : s === 'broken' ? e instanceof TooBig ? t('viewer.office_too_big') : t('viewer.office_failed_hint') : '')
          if (s === 'broken') console.error(e)
          setState(s)
          return null
        }
      }
      const broken = () => 'broken' as const
      const noCode = () => 'code' as const
      setState('loading')
      void (async () => {
        const got = await tryTo(() => bytesOrDirect(ctx, signal), (e) => (e instanceof DirectBlocked ? 'blocked' : 'unread'))
        if (!got) return
        if (kind === 'sheet') {
          const lib = await tryTo(() => import('./sheet'), noCode)
          const r = lib && (await tryTo(() => lib.v.readSheets(got.v), broken))
          if (!r) return
          setSheets(r.v)
        } else {
          doc!.head.querySelectorAll('style').forEach((s) => s.remove())
          doc!.body.replaceChildren()
          undo.push(guardLinks(doc!.body))
          const draw = await tryTo(
            () => (kind === 'word' ? import('./word').then((m) => m.drawWord) : import('./slides').then((m) => m.drawSlides)),
            noCode,
          )
          if (!draw) return
          const done = await tryTo(async () => {
            const stop = await draw.v(got.v, doc!, signal)
            if (signal.aborted) stop() // closed while it was drawing
            else undo.push(stop)
          }, broken)
          if (!done) return
        }
        setState('ready')
      })()
    }),
  )

  // A failure takes the frame away: the next attempt starts when a new one has loaded.
  const retry = () => {
    setPage(null)
    setState('loading')
    setAttempt((n) => n + 1)
  }
  const title = () => {
    const s = state()
    return s === 'blocked' ? t('viewer.direct_blocked') : s === 'unread' ? t('viewer.read_failed') : s === 'code' ? t('viewer.preview_failed') : t('viewer.office_failed')
  }
  const failed = () => state() !== 'loading' && state() !== 'ready'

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
      <Switch>
        <Match when={failed()}>
          <Notice title={title()} hint={hint()}>
            <Show when={state() === 'unread' || state() === 'code'}>
              <Button variant="primary" onClick={retry}>{t('common.retry')}</Button>
            </Show>
            <Button icon="download" onClick={() => ctx.download()}>{t('act.download')}</Button>
            <For each={ctx.iframes}>
              {(f, i) => <Button icon="external" onClick={() => ctx.showIframe(i())}>{t('viewer.preview_with', { name: f.name })}</Button>}
            </For>
          </Notice>
        </Match>
        <Match when={kind === 'sheet'}>
          <Show when={state() === 'ready' && sheets()} fallback={<div class="vw-wait"><Spinner /></div>}>
            {(s) => (
              <div class="vw-panel">
                <SheetTable sheets={s()} />
              </div>
            )}
          </Show>
        </Match>
        <Match when={true}>
          <div class="vw-panel vw-office">
            {/* Laid out from the start (the libraries measure it), covered until the document is drawn. */}
            <iframe
              class="vw-frame"
              sandbox={docSandbox(kind)}
              srcdoc={DOC_PAGE}
              title={ctx.data.name}
              onLoad={(e) => {
                // Only our own empty page, never whatever else the frame might come to show.
                const doc = e.currentTarget.contentDocument
                if (doc?.URL === 'about:srcdoc') setPage(doc)
              }}
            />
            <Show when={state() === 'loading'}>
              <div class="vw-office-wait"><Spinner /></div>
            </Show>
          </div>
        </Match>
      </Switch>
    </Show>
  )
}

import { Show, type JSX, type ParentProps } from 'solid-js'
import { Portal } from 'solid-js/web'
import type { Obj } from '~/api/types'
import { t, type DictKey } from '~/i18n'
import { typeLabel } from '~/lib/filetype'
import { formatDate, formatSize } from '~/lib/format'
import { Button } from '~/ui/Button'
import { Spinner } from '~/ui/Feedback'
import { Icon, type IconName } from '~/ui/Icon'

/** Small translucent button of the dark top bar; icon-only unless `text`. */
export function ToolButton(p: {
  icon: IconName
  label: string
  text?: boolean
  /** Opens a menu (aria-haspopup; the menu keeps its aria-expanded). */
  menu?: boolean
  disabled?: boolean
  onClick: (e: MouseEvent & { currentTarget: HTMLButtonElement }) => void
}) {
  return (
    <button type="button" class="vw-btn" classList={{ ico: !p.text }} title={p.label} aria-label={p.label} aria-haspopup={p.menu ? 'menu' : undefined} disabled={p.disabled} onClick={(e) => p.onClick(e)}>
      <Icon name={p.icon} size={15} />
      <Show when={p.text}>
        <span class="vw-lbl">{p.label}</span>
      </Show>
    </button>
  )
}

/** A view's own controls, shown in the viewer's top bar. */
export function Tools(p: ParentProps<{ at: HTMLElement }>) {
  return <Portal mount={p.at}>{p.children}</Portal>
}

/** Card in the middle of the stage: a message, an optional detail and buttons. */
export function Notice(p: ParentProps<{ title: string; hint?: string; icon?: JSX.Element }>) {
  return (
    <div class="vw-card" role="status">
      {p.icon}
      <div class="vw-card-title">{p.title}</div>
      <Show when={p.hint}>
        <div class="vw-card-hint">{p.hint}</div>
      </Show>
      <div class="vw-card-acts">{p.children}</div>
    </div>
  )
}

/** Something could not be shown; downloading the file still works, and trying again when `retry` is given. */
export function Failed(p: { title: string; hint?: string; download: () => void; retry?: () => void }) {
  return (
    <Notice title={p.title} hint={p.hint}>
      <Show when={p.retry}>
        {(retry) => <Button variant="primary" onClick={() => retry()()}>{t('common.retry')}</Button>}
      </Show>
      <Button variant={p.retry ? undefined : 'primary'} icon="download" onClick={() => p.download()}>{t('act.download')}</Button>
    </Notice>
  )
}

/** Loading (a spinner after 300 ms), or why it failed with a retry. */
export function Wait(p: { error: string; retry: () => void }) {
  return (
    <Show when={p.error} fallback={<div class="vw-wait"><Spinner /></div>}>
      <Notice title={t('viewer.load_failed')} hint={p.error}>
        <Button variant="primary" onClick={() => p.retry()}>{t('common.retry')}</Button>
      </Notice>
    </Show>
  )
}

/** A view whose code would not load or that broke: the error goes to the console, the user gets advice in their language. */
export function hintFor(err: unknown): string {
  console.error(err)
  return t('viewer.failed_hint')
}

/** The line of details under the stage (spec §9.1): size, type, modified. */
export function InfoLine(p: { o: Obj | null | undefined }) {
  return (
    <div class="vw-info">
      <Show when={p.o}>
        {(o) => (
          <>
            <b>{formatSize(o().size)}</b>
            <span>{typeLabel(o(), (k) => t(k as DictKey))}</span>
            <span>{formatDate(o().modified)}</span>
          </>
        )}
      </Show>
    </div>
  )
}

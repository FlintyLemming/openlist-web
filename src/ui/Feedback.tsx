import { createSignal, onCleanup, Show, type JSX, type ParentProps } from 'solid-js'
import { t } from '~/i18n'
import { IconButton } from './Button'
import { Icon } from './Icon'

/** Loading ring that only appears once loading has lasted `delay` ms (default 300). */
export function Spinner(props: { delay?: number }) {
  const [shown, setShown] = createSignal(false)
  const timer = setTimeout(() => setShown(true), props.delay ?? 300)
  onCleanup(() => clearTimeout(timer))
  return (
    <Show when={shown()}>
      <span class="spinner" role="status" aria-label={t('common.loading')} />
    </Show>
  )
}

/** Blue count pill; hidden at zero. */
export function Badge(props: { n: number }) {
  return (
    <Show when={props.n > 0}>
      <span class="badge">{props.n > 99 ? '99+' : props.n}</span>
    </Show>
  )
}

/** 8px rounded bar; `value` is a percentage (0–100). Width changes are not animated. */
export function ProgressBar(props: { value: number; tone?: 'blue' | 'teal' | 'green'; label?: string }) {
  const pct = () => Math.min(100, Math.max(0, props.value || 0))
  return (
    <div class="pb" role="progressbar" aria-label={props.label} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(pct())}>
      <i class={props.tone ?? 'blue'} style={{ width: `${pct()}%` }} />
    </div>
  )
}

/**
 * Light-blue notice strip with an info icon; closable when `onClose` is given. `role="alert"` for a failure that appears in
 * answer to something the user did: screen readers read it out at once.
 */
export function InfoBar(props: ParentProps<{ onClose?: () => void; role?: 'alert' | 'status'; actions?: JSX.Element }>) {
  return (
    <div class="infobar" role={props.role}>
      <Icon name="info" />
      <div class="infobar-body">{props.children}</div>
      {props.actions}
      <Show when={props.onClose}>
        <IconButton icon="close" label={t('common.close')} variant="ghost" onClick={() => props.onClose?.()} />
      </Show>
    </div>
  )
}

export function StatusDot(props: { on: boolean; hollow?: boolean }) {
  return <span class="dot" classList={{ off: !props.on, hollow: !!props.hollow }} aria-hidden="true" />
}

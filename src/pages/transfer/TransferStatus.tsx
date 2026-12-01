import { For, Show } from 'solid-js'
import { t, template } from '~/i18n'
import { formatSize } from '~/lib/format'

export function TransferStatus(props: { running: number; speed: number; error: string | null }) {
  const parts = () => template('transfer.running_n', { n: props.running }).split(/(\{n\})/)
  return (
    <div class="stat">
      <span>
        <For each={parts()}>{(part) => (part === '{n}' ? <b>{props.running}</b> : part)}</For>
      </span>
      <span>
        {t('transfer.total_speed')} <b>{props.speed > 0 ? `${formatSize(props.speed)}/s` : '—'}</b>
      </span>
      <span class="stat-sp" />
      <Show when={props.error} fallback={<span>{t('transfer.auto_refresh')}</span>}>
        {(msg) => <span class="tt-stat-err">{t('transfer.refresh_failed', { msg: msg() })}</span>}
      </Show>
    </div>
  )
}

import { For, onCleanup, Show } from 'solid-js'
import { t, template } from '~/i18n'
import { formatSize } from '~/lib/format'
import { Button, IconButton } from '~/ui/Button'
import { returnFocus } from '~/ui/focus'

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
      <Show when={props.error} fallback={<span class="tt-auto">{t('transfer.auto_refresh')}</span>}>
        {(msg) => {
          const text = () => t('transfer.refresh_failed', { msg: msg() })
          return <span class="tt-stat-err" title={text()}>{text()}</span>
        }}
      </Show>
    </div>
  )
}

export function TransferSelectBar(props: {
  count: number
  allSelected?: boolean
  canMore: boolean
  onSelectAll: () => void
  onMore: (e: MouseEvent) => void
  onClear: () => void
}) {
  let bar!: HTMLDivElement
  const keepFocus = (e: MouseEvent) => e.preventDefault()
  const parts = () => template('transfer.selected_n', { n: props.count }).split(/(\{n\})/)
  onCleanup(() => {
    if (bar.contains(document.activeElement)) returnFocus(null)
  })
  return (
    <div ref={bar} class="selbar" role="toolbar" aria-label={t('transfer.selected_n', { n: props.count })}>
      <span class="selbar-count">
        <For each={parts()}>{(part) => (part === '{n}' ? <b>{props.count}</b> : part)}</For>
      </span>
      <Button onMouseDown={keepFocus} onClick={() => (props.allSelected ? props.onClear() : props.onSelectAll())}>
        {props.allSelected ? t('act.deselectAll') : t('act.selectAll')}
      </Button>
      <Button icon="more" aria-haspopup="menu" disabled={!props.canMore} onMouseDown={keepFocus} onClick={props.onMore}>
        {t('tool.more')}
      </Button>
      <IconButton icon="close" variant="ghost" label={t('common.cancel')} onMouseDown={keepFocus} onClick={props.onClear} />
    </div>
  )
}

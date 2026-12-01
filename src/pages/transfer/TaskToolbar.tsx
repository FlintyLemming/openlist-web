import { Show } from 'solid-js'
import { t } from '~/i18n'
import type { Filter } from '~/lib/task-state'
import { Perm, permBit } from '~/state/session'
import { Button, IconButton } from '~/ui/Button'
import { openMenuFrom, type MenuItem } from '~/ui/Menu'
import { Segmented } from '~/ui/Segmented'
import type { ClearOp } from './taskOps'

export interface TaskToolbarProps {
  filter: Filter
  counts: Record<Filter, number>
  canRetry: boolean
  canCancel: boolean
  canDelete: boolean
  onRetry: () => void
  onCancel: () => void
  onDelete: () => void
  onClear: (op: ClearOp) => void
  onFilter: (f: Filter) => void
  onRefresh: () => void
}

export function TaskToolbar(props: TaskToolbarProps) {
  const keepFocus = (e: MouseEvent) => e.preventDefault()

  const clearMenu = (e: MouseEvent) => {
    const items: MenuItem[] = [
      { id: 'clear_succeeded', label: t('task.clear_succeeded'), onSelect: () => props.onClear('clear_succeeded') },
      { id: 'retry_failed', label: t('task.retry_failed'), onSelect: () => props.onClear('retry_failed') },
      { id: 'clear_done', label: t('task.clear_done'), danger: true, onSelect: () => props.onClear('clear_done') },
    ]
    openMenuFrom(e, items)
  }

  return (
    <div class="bar2 tr-bar" role="toolbar" aria-label={t('transfer.toolbar')}>
      <Show when={permBit(Perm.OfflineDownload)}>
        <Button
          variant="primary"
          icon="plus"
          onMouseDown={keepFocus}
          onClick={() => void import('./NewDownloadDialog').then((m) => m.newDownloadDialog())}
        >
          {t('offline.new')}
        </Button>
        <span class="vsep" />
      </Show>
      <Button icon="retry" disabled={!props.canRetry} onMouseDown={keepFocus} onClick={props.onRetry}>
        {t('task.retry')}
      </Button>
      <Button icon="stop" disabled={!props.canCancel} onMouseDown={keepFocus} onClick={props.onCancel}>
        {t('task.cancel')}
      </Button>
      <Button icon="delete" disabled={!props.canDelete} onMouseDown={keepFocus} onClick={props.onDelete}>
        {t('task.delete')}
      </Button>
      <Button icon="broom" caret aria-haspopup="menu" onMouseDown={keepFocus} onClick={clearMenu}>
        {t('task.clear_menu')}
      </Button>
      <span class="sp" />
      <Segmented
        label={t('transfer.filter')}
        value={props.filter}
        items={[
          { value: 'all', label: t('transfer.f_all'), count: props.counts.all },
          { value: 'running', label: t('transfer.f_running'), count: props.counts.running },
          { value: 'failed', label: t('transfer.f_failed'), count: props.counts.failed },
          { value: 'finished', label: t('transfer.f_finished'), count: props.counts.finished },
        ]}
        onChange={props.onFilter}
      />
      <IconButton icon="refresh" label={t('act.refresh')} onMouseDown={keepFocus} onClick={props.onRefresh} />
    </div>
  )
}

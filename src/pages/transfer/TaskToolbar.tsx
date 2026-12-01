import { t } from '~/i18n'
import type { Filter } from '~/lib/task-state'
import { IconButton } from '~/ui/Button'
import { Segmented } from '~/ui/Segmented'

export interface TaskToolbarProps {
  filter: Filter
  counts: Record<Filter, number>
  onFilter: (f: Filter) => void
  onRefresh: () => void
}

export function TaskToolbar(props: TaskToolbarProps) {
  const keepFocus = (e: MouseEvent) => e.preventDefault()
  return (
    <div class="bar2 tr-bar" role="toolbar" aria-label={t('transfer.toolbar')}>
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

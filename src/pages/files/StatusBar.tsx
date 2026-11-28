import { Show } from 'solid-js'
import { t } from '~/i18n'
import { formatSize } from '~/lib/format'
import type { Obj } from '~/api/types'

type Props = { count: number; details?: Obj['mount_details'] }

export function StatusBar(props: Props) {
  const total = () => props.details?.total_space ?? 0
  const free = () => props.details?.free_space ?? 0
  return (
    <div class="stat">
      <span>{t('status.total', { n: props.count })}</span>
      <span class="stat-sp" />
      <Show when={total() > 0}>
        <span>{t('files.space', { free: formatSize(free()), total: formatSize(total()) })}</span>
        <div class="meter" aria-hidden="true">
          <i style={{ width: `${Math.min(100, Math.max(0, ((total() - free()) / total()) * 100))}%` }} />
        </div>
      </Show>
    </div>
  )
}

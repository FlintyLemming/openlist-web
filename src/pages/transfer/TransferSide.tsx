import { For, Show } from 'solid-js'
import { appConfig } from '~/config'
import { t, type DictKey } from '~/i18n'
import { TYPES_OF, type Category } from '~/lib/task-state'
import { hrefFor, navigate } from '~/state/router'
import { tasks } from '~/state/tasks'
import { uploadQueue } from '~/state/uploads'
import { Icon, type IconName } from '~/ui/Icon'

interface CatItem {
  id: Category
  label: DictKey
  icon: IconName
  href: string
  count: () => number
}

const CATS: CatItem[] = [
  { id: 'all', label: 'transfer.cat_all', icon: 'list', href: '/@transfer', count: () => tasks.running() + uploadQueue.activeCount() },
  { id: 'offline', label: 'transfer.cat_offline', icon: 'download', href: '/@transfer/offline', count: () => tasks.running(TYPES_OF.offline) },
  {
    id: 'upload',
    label: 'transfer.cat_upload',
    icon: 'upload',
    href: '/@transfer/upload',
    count: () => tasks.running(TYPES_OF.upload) + uploadQueue.activeCount(),
  },
  { id: 'copy', label: 'transfer.cat_copy', icon: 'copy', href: '/@transfer/copy', count: () => tasks.running(TYPES_OF.copy) },
  {
    id: 'decompress',
    label: 'transfer.cat_decompress',
    icon: 'archive',
    href: '/@transfer/decompress',
    count: () => tasks.running(TYPES_OF.decompress),
  },
]

export function TransferSide(props: { active: Category }) {
  const onClick = (e: MouseEvent, href: string) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    navigate(href)
  }

  return (
    <aside class="side tr-side" aria-label={t('transfer.tasks')}>
      <div class="tr-sh">{t('transfer.tasks')}</div>
      <For each={CATS}>
        {(c) => (
          <a
            class="ti"
            classList={{ on: props.active === c.id }}
            href={hrefFor(appConfig.basePath, c.href)}
            aria-current={props.active === c.id ? 'page' : undefined}
            onClick={(e) => onClick(e, c.href)}
          >
            <Icon name={c.icon} size={14} />
            <span class="tn">{t(c.label)}</span>
            <Show when={c.count() > 0}>
              <span class="n">{c.count()}</span>
            </Show>
          </a>
        )}
      </For>
    </aside>
  )
}

import { createMemo, For, Show } from 'solid-js'
import { appConfig } from '~/config'
import { t, type DictKey } from '~/i18n'
import { TYPES_OF, type Category } from '~/lib/task-state'
import { hrefFor, navigate } from '~/state/router'
import { isAdmin } from '~/state/session'
import { tasks } from '~/state/tasks'
import { uploadQueue } from '~/state/uploads'
import { StatusDot } from '~/ui/Feedback'
import { Select } from '~/ui/Field'
import { Icon, type IconName } from '~/ui/Icon'
import { SIDE_ALWAYS, toolLabel, TOOLS, toolStatus, type ToolStatus } from './tools'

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

const STATUS_KEY: Record<ToolStatus, DictKey> = {
  ready: 'dl.ready',
  not_ready: 'dl.not_ready',
  unset: 'dl.unset',
}

export interface TransferSideProps {
  active: Category
  onDownloaders?: boolean
  ready?: ReadonlySet<string>
  values?: Record<string, string>
}

export function TransferSide(props: TransferSideProps) {
  const onClick = (e: MouseEvent, href: string, query?: Record<string, string>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    navigate(href, query ? { query } : undefined)
  }

  const ready = () => props.ready ?? new Set<string>()
  const values = () => props.values ?? {}
  const sideTools = createMemo(() =>
    TOOLS.filter((d) => SIDE_ALWAYS.has(d.name) || toolStatus(d, ready(), values()) !== 'unset'),
  )

  return (
    <aside class="side tr-side" aria-label={t('transfer.tasks')}>
      <div class="tr-sh">{t('transfer.tasks')}</div>
      <For each={CATS}>
        {(c) => (
          <a
            class="ti"
            classList={{ on: !props.onDownloaders && props.active === c.id }}
            href={hrefFor(appConfig.basePath, c.href)}
            aria-current={!props.onDownloaders && props.active === c.id ? 'page' : undefined}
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

      <Show when={isAdmin()}>
        <div class="tr-sh tr-sh-dl">
          <span>{t('dl.section')}</span>
          <span class="tr-admin-tag">{t('dl.admin_tag')}</span>
        </div>
        <For each={sideTools()}>
          {(d) => {
            const st = () => toolStatus(d, ready(), values())
            return (
              <a
                class="ti tr-dl-item"
                href={hrefFor(appConfig.basePath, '/@transfer/downloaders', { tool: d.name })}
                onClick={(e) => onClick(e, '/@transfer/downloaders', { tool: d.name })}
              >
                <StatusDot on={st() === 'ready'} hollow={st() !== 'ready'} />
                <span class="tn">{toolLabel(d.name)}</span>
                <span class="tr-dl-v">{t(STATUS_KEY[st()])}</span>
              </a>
            )
          }}
        </For>
        <a
          class="ti"
          classList={{ on: !!props.onDownloaders }}
          href={hrefFor(appConfig.basePath, '/@transfer/downloaders')}
          aria-current={props.onDownloaders ? 'page' : undefined}
          onClick={(e) => onClick(e, '/@transfer/downloaders')}
        >
          <Icon name="gear" size={14} />
          <span class="tn">{t('dl.title')}</span>
        </a>
      </Show>
    </aside>
  )
}

/** Phone top category selector replacing TransferSide below 768px (spec §15). */
export function TransferCatSelect(props: { active: Category; onDownloaders?: boolean }) {
  const options = createMemo(() => {
    const base = CATS.map((c) => ({ value: c.href, label: t(c.label) }))
    if (isAdmin()) base.push({ value: '/@transfer/downloaders', label: t('dl.title') })
    return base
  })
  const value = () =>
    props.onDownloaders ? '/@transfer/downloaders' : (CATS.find((c) => c.id === props.active)?.href ?? '/@transfer')
  return (
    <div class="tr-cat-bar">
      <Select aria-label={t('transfer.category')} value={value()} options={options()} onChange={(href) => navigate(href)} />
    </div>
  )
}

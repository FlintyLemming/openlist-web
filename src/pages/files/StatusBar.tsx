import { For, Show } from 'solid-js'
import { t, template, type DictKey } from '~/i18n'
import { formatSize } from '~/lib/format'
import type { Obj } from '~/api/types'
import { IconButton } from '~/ui/Button'

type Pager = { page: number; pages: number; go: (page: number) => void }
type Props = { count: number; selected: readonly Obj[]; loaded?: number; details?: Obj['mount_details']; pager?: Pager }

/** A dictionary string with `{n}` shown in bold, as the mockup's counters are (its plural forms chosen for the values first). */
function Counted(props: { k: DictKey; values: Record<string, string | number> }) {
  return (
    <span>
      <For each={template(props.k, props.values).split(/(\{\w+\})/)}>
        {(part) => {
          const name = /^\{(\w+)\}$/.exec(part)?.[1]
          if (name === undefined) return part
          const value = () => props.values[name] ?? part
          if (name === 'n') return <b>{value()}</b>
          // A size in one piece: a selection bar that wraps (a phone's) breaks before "46 B", not inside it.
          return name === 'size' ? <span class="nobr">{value()}</span> : <>{value()}</>
        }}
      </For>
    </span>
  )
}

/** 已选择 N 个项目（size）; also shown by the touch selection bar. */
export function Selection(props: { objs: readonly Obj[] }) {
  const dirs = () => props.objs.filter((o) => o.is_dir).length
  const size = () => formatSize(props.objs.reduce((s, o) => (o.is_dir ? s : s + o.size), 0))
  const n = () => props.objs.length
  // Folder sizes are unknown: the size covers the selected files, and any folders are counted instead.
  const k = (): DictKey => (dirs() === n() ? 'status.selected_only_dirs' : dirs() ? 'status.selected_dirs' : 'status.selected_size')
  return <Counted k={k()} values={{ n: n(), size: size(), k: dirs() }} />
}

export function StatusBar(props: Props) {
  const total = () => props.details?.total_space ?? 0
  const free = () => props.details?.free_space ?? 0
  const allLoadedPartial = () =>
    props.loaded !== undefined && props.loaded > 0 && props.count > props.loaded && props.selected.length === props.loaded
  return (
    <div class="stat">
      <Counted k="status.total" values={{ n: props.count }} />
      <Show when={props.selected.length > 0}>
        <Selection objs={props.selected} />
        <Show when={allLoadedPartial()}>
          <span class="stat-hint">{t('status.selected_loaded', { n: props.selected.length, total: props.count })}</span>
        </Show>
      </Show>
      <span class="stat-sp" />
      <Show when={total() > 0}>
        <span class="stat-space">{t('files.space', { free: formatSize(free()), total: formatSize(total()) })}</span>
        <div class="meter" aria-hidden="true">
          <i style={{ width: `${Math.min(100, Math.max(0, ((total() - free()) / total()) * 100))}%` }} />
        </div>
      </Show>
      <Show when={props.pager}>
        {(p) => (
          <span class="pager">
            <IconButton icon="back" label={t('files.prev_page')} variant="ghost" disabled={p().page <= 1} onClick={() => p().go(p().page - 1)} />
            <span>{t('files.page_of', { p: p().page, total: p().pages })}</span>
            <IconButton icon="forward" label={t('files.next_page')} variant="ghost" disabled={p().page >= p().pages} onClick={() => p().go(p().page + 1)} />
          </span>
        )}
      </Show>
    </div>
  )
}

import { Show } from 'solid-js'
import type { Obj } from '~/api/types'
import { t } from '~/i18n'
import { prefs, setPref } from '~/state/prefs'
import { narrow } from '~/state/viewport'
import { Button, IconButton } from '~/ui/Button'
import { openSheet, type MenuItem } from '~/ui/Menu'
import { Segmented } from '~/ui/Segmented'

export interface ShareToolbarProps {
  selected: readonly Obj[]
  canPackage: boolean
  canPreview?: boolean
  onPreview?: () => void
  onDownload: () => void
  onPackage: () => void
  onCopyLinks: () => void
  onRefresh?: () => void
  canSelectAll?: boolean
  allSelected?: boolean
  onSelectAll?: () => void
  onClearSelection?: () => void
}

/** Share page toolbar (spec §11.1): optional preview, download, package download, copy direct links, and view toggle. */
export function ShareToolbar(props: ShareToolbarProps) {
  const keepFocus = (e: MouseEvent) => e.preventDefault()
  const hasFiles = () => props.selected.some((o) => !o.is_dir)
  const singleFile = () => props.selected.length === 1 && !props.selected[0]!.is_dir
  const canPackNow = () => props.selected.length > 0 && (props.selected.length > 1 || props.selected.some((o) => o.is_dir))

  const openMore = (e: MouseEvent) => {
    const folderItems: MenuItem[] = [
      ...(props.onSelectAll
        ? [
            props.allSelected && props.onClearSelection
              ? { id: 'deselectAll', label: t('act.deselectAll'), onSelect: props.onClearSelection }
              : { id: 'selectAll', label: t('act.selectAll'), disabled: !props.canSelectAll, onSelect: props.onSelectAll },
          ]
        : []),
      ...(props.onRefresh ? [{ id: 'refresh', label: t('act.refresh'), icon: 'refresh' as const, onSelect: props.onRefresh }] : []),
    ]
    const items: MenuItem[] = [
      ...(props.canPreview && props.onPreview
        ? [{ id: 'preview', label: t('share.preview'), disabled: !singleFile(), onSelect: props.onPreview }]
        : []),
      { id: 'download', label: t('share.download'), icon: 'download', disabled: !hasFiles(), onSelect: props.onDownload },
      ...(props.canPackage
        ? [{ id: 'package', label: t('act.packageDownload'), icon: 'download' as const, disabled: !canPackNow(), onSelect: props.onPackage }]
        : []),
      { id: 'copy', label: t('share.copy_links'), icon: 'link', disabled: !hasFiles(), onSelect: props.onCopyLinks },
      { separator: true },
      { id: 'list', label: t('view.list'), checked: prefs.view === 'list', radio: true, onSelect: () => setPref('view', 'list') },
      { id: 'grid', label: t('view.grid'), checked: prefs.view === 'grid', radio: true, onSelect: () => setPref('view', 'grid') },
      ...(folderItems.length ? [{ separator: true as const }, ...folderItems] : []),
    ]
    openSheet(items, t('tool.more'), e.currentTarget as HTMLElement)
  }

  return (
    <div class="fp-tools shp-tools">
      <div class="bar2" role="toolbar" aria-label={t('files.toolbar')}>
        <Show
          when={!narrow()}
          fallback={
            <>
              <span class="sp" />
              <IconButton icon="more" label={t('tool.more')} aria-haspopup="menu" onMouseDown={keepFocus} onClick={openMore} />
            </>
          }
        >
          <Show when={props.canPreview && props.onPreview}>
            <Button disabled={!singleFile()} onMouseDown={keepFocus} onClick={() => props.onPreview?.()}>
              {t('share.preview')}
            </Button>
          </Show>
          <Button icon="download" disabled={!hasFiles()} onMouseDown={keepFocus} onClick={props.onDownload}>
            {t('share.download')}
          </Button>
          <Show when={props.canPackage}>
            <Button icon="download" disabled={!canPackNow()} onMouseDown={keepFocus} onClick={props.onPackage}>
              {t('act.packageDownload')}
            </Button>
          </Show>
          <Button icon="link" disabled={!hasFiles()} onMouseDown={keepFocus} onClick={props.onCopyLinks}>
            {t('share.copy_links')}
          </Button>
          <span class="sp" />
          <Segmented
            label={t('tool.view')}
            value={prefs.view}
            items={[
              { value: 'list', icon: 'list', title: t('view.list') },
              { value: 'grid', icon: 'grid', title: t('view.grid') },
            ]}
            onChange={(v) => setPref('view', v)}
          />
        </Show>
      </div>
    </div>
  )
}

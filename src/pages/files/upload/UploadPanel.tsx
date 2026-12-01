import { createEffect, createMemo, createSignal, on, onCleanup, Show } from 'solid-js'
import { t, type DictKey } from '~/i18n'
import { fileKind } from '~/lib/filetype'
import { formatSize } from '~/lib/format'
import { prefs } from '~/state/prefs'
import { isActive, uploadQueue, type UploadItem, type UploadStatus } from '~/state/uploads'
import { Button, IconButton } from '~/ui/Button'
import { ProgressBar } from '~/ui/Feedback'
import { FileIcon } from '~/ui/FileIcon'
import { VirtualList } from '~/ui/VirtualList'

const ROW_H = 48

const STATUS: Record<UploadStatus, DictKey> = {
  pending: 'upload.st_pending',
  uploading: 'upload.st_uploading',
  backending: 'upload.st_backending',
  done: 'upload.st_done',
  error: 'upload.st_error',
  canceled: 'upload.st_canceled',
}

const rate = (bytesPerSec: number) => `${formatSize(bytesPerSec)}/s`

function Row(props: { item: UploadItem }) {
  const it = () => props.item
  const meta = () => {
    const i = it()
    if (i.status !== 'uploading') return t(STATUS[i.status])
    return `${Math.floor(i.progress)}%${i.speed > 0 ? ` · ${rate(i.speed)}` : ''}`
  }
  const tone = () => (it().status === 'done' ? 'green' : it().status === 'backending' ? 'teal' : 'blue')
  return (
    <div class="up-row" style={{ height: `${ROW_H}px` }}>
      <FileIcon kind={fileKind({ is_dir: false, type: 0, name: it().name })} />
      <div class="up-main">
        <div class="up-name" title={it().relPath}>
          {it().name}
        </div>
        <div class="up-line">
          <Show when={it().status === 'error'} fallback={<ProgressBar value={it().progress} tone={tone()} />}>
            <span class="up-err" title={it().error}>
              {it().error}
            </span>
          </Show>
          <span class="up-meta" classList={{ err: it().status === 'error' }}>
            {meta()}
          </span>
        </div>
      </div>
      <Show when={it().status === 'error' || it().status === 'canceled'}>
        <IconButton
          icon="retry"
          variant="ghost"
          label={t('common.retry')}
          // with the options as they are now: after "file exists" the user ticks 覆盖同名文件 and retries
          onClick={() => uploadQueue.retry(it().id, { overwrite: prefs.uploadOverwrite, asTask: prefs.uploadAsTask })}
        />
        {/* 清除已完成 leaves these rows: this is how they go. */}
        <IconButton icon="close" variant="ghost" label={t('upload.remove')} onClick={() => uploadQueue.remove(it().id)} />
      </Show>
      <Show when={isActive(it().status)}>
        <IconButton icon="close" variant="ghost" label={t('common.cancel')} onClick={() => uploadQueue.cancel(it().id)} />
      </Show>
    </div>
  )
}

/** Bottom-right list of this tab's uploads (spec §8.9). Mounted once for the whole app, so navigating keeps it. */
export function UploadPanel() {
  const items = uploadQueue.uploads
  const [collapsed, setCollapsed] = createSignal(false)
  const busy = createMemo(() => uploadQueue.activeCount() > 0)
  const count = (s: UploadStatus) => items().reduce((n, i) => n + (i.status === s ? 1 : 0), 0)
  const speed = () => items().reduce((sum, i) => sum + (i.status === 'uploading' ? i.speed : 0), 0)
  const title = () => {
    const n = { done: count('done'), total: items().length }
    if (busy()) return t('upload.title_active', n) + (speed() > 0 ? ` · ${rate(speed())}` : '')
    const failed = count('error')
    return t('upload.title_idle', n) + (failed ? ` · ${t('upload.failed_n', { n: failed })}` : '')
  }

  // Reloading or closing the tab while files upload asks first; moving around inside the app does not stop them.
  createEffect(
    on(busy, (b) => {
      if (!b) return
      const warn = (e: BeforeUnloadEvent) => {
        e.preventDefault()
        e.returnValue = true // older Chromium needs it
      }
      window.addEventListener('beforeunload', warn)
      onCleanup(() => window.removeEventListener('beforeunload', warn))
    }),
  )

  return (
    <Show when={items().length > 0}>
      <section class="up-panel" classList={{ collapsed: collapsed() }} aria-label={t('upload.panel')}>
        <div class="up-head">
          <span class="up-title">{title()}</span>
          <IconButton
            icon={collapsed() ? 'chevron-up' : 'chevron-down'}
            variant="ghost"
            label={collapsed() ? t('upload.expand') : t('upload.collapse')}
            aria-expanded={!collapsed()}
            onClick={() => setCollapsed((c) => !c)}
          />
        </div>
        <Show when={!collapsed()}>
          <VirtualList
            class="up-list"
            count={items().length}
            rowHeight={ROW_H}
            overscan={4}
            renderRow={(i) => <Show when={items()[i]}>{(item) => <Row item={item()} />}</Show>}
          />
          <div class="up-foot">
            <Button disabled={count('done') === 0} onClick={() => uploadQueue.clearFinished()}>
              {t('upload.clear')}
            </Button>
          </div>
        </Show>
      </section>
    </Show>
  )
}

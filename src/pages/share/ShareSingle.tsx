import { Show } from 'solid-js'
import type { FsGetData } from '~/api/types'
import { t } from '~/i18n'
import { fileKind } from '~/lib/filetype'
import { formatDate, formatSize } from '~/lib/format'
import { Button } from '~/ui/Button'
import { FileIcon } from '~/ui/FileIcon'

export interface ShareSingleProps {
  obj: FsGetData
  onDownload: () => void
  onCopyLink: () => void
  onPreview?: () => void
}

/** Single-file share card: icon, name, size/modified metadata, optional preview, download and copy-link buttons. */
export function ShareSingle(props: ShareSingleProps) {
  const modified = () => formatDate(props.obj.modified)
  return (
    <div class="shp-single">
      <div class="shp-card">
        <FileIcon kind={fileKind(props.obj)} size={48} />
        <div class="shp-card-name" title={props.obj.name}>{props.obj.name}</div>
        <div class="shp-card-meta">
          <span>{formatSize(props.obj.size)}</span>
          <Show when={modified()}>
            <span>·</span>
            <span>{modified()}</span>
          </Show>
        </div>
        <div class="shp-card-acts">
          <Show when={props.onPreview}>
            {(fn) => <Button onClick={() => fn()()}>{t('share.preview')}</Button>}
          </Show>
          <Button variant="primary" icon="download" onClick={props.onDownload}>
            {t('share.download')}
          </Button>
          <Button icon="link" onClick={props.onCopyLink}>
            {t('share.copy_links')}
          </Button>
        </div>
      </div>
    </div>
  )
}

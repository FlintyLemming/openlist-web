import { For, Show } from 'solid-js'
import { t } from '~/i18n'
import { fileKind } from '~/lib/filetype'
import { formatSize } from '~/lib/format'
import { Button } from '~/ui/Button'
import { FileIcon } from '~/ui/FileIcon'
import type { ViewCtx } from './context'
import { Notice } from './parts'

/** "无法预览" panel (spec §9.2): the file's icon and size, download, copy link, and any custom previews. */
export function Unsupported(props: { ctx: ViewCtx; title?: string }) {
  const d = props.ctx.data
  return (
    <Notice icon={<FileIcon kind={fileKind(d)} size={48} />} title={props.title ?? t('viewer.no_preview')} hint={formatSize(d.size)}>
      <Show when={!props.ctx.archivePass}>
        <Button icon="link" onClick={() => props.ctx.copyLink()}>{t('act.copyLink')}</Button>
      </Show>
      <Button variant="primary" icon="download" onClick={() => props.ctx.download()}>{t('act.download')}</Button>
      <For each={props.ctx.iframes}>
        {(f, i) => <Button icon="external" onClick={() => props.ctx.showIframe(i())}>{t('viewer.preview_with', { name: f.name })}</Button>}
      </For>
    </Notice>
  )
}

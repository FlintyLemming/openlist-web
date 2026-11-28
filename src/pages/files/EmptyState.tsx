import { Show } from 'solid-js'
import { t } from '~/i18n'
import { navigate } from '~/state/router'
import { isAdmin } from '~/state/session'
import { Button } from '~/ui/Button'
import { FileIcon } from '~/ui/FileIcon'

export function EmptyState(props: { kind: 'empty' | 'no-storage' }) {
  return (
    <div class="empty">
      <FileIcon kind={props.kind === 'empty' ? 'folder' : 'nas'} size={48} />
      <div class="empty-title">{props.kind === 'empty' ? t('files.empty') : t('files.no_storage')}</div>
      <Show when={props.kind === 'no-storage'}>
        <div class="empty-hint">{isAdmin() ? t('files.no_storage_hint') : t('files.no_storage_guest')}</div>
        <Show when={isAdmin()}>
          <Button variant="primary" onClick={() => navigate('/@manage/storages')}>
            {t('files.add_storage')}
          </Button>
        </Show>
      </Show>
    </div>
  )
}

import { Show } from 'solid-js'
import { t } from '~/i18n'
import { dir } from '~/state/files'
import { navigate } from '~/state/router'
import { can, isAdmin, Perm } from '~/state/session'
import { Button } from '~/ui/Button'
import { FileIcon } from '~/ui/FileIcon'
import { runAction } from './actions'
import { buildCtx } from './menus'

export function EmptyState(props: { kind: 'empty' | 'no-storage' }) {
  const writable = () => props.kind === 'empty' && (can(Perm.Write) || !!dir.data()?.write)
  return (
    <div class="empty">
      <FileIcon kind={props.kind === 'empty' ? 'folder' : 'nas'} size={48} />
      <div class="empty-title">
        {props.kind === 'empty' ? t('files.empty') : isAdmin() ? t('files.no_storage') : t('files.no_storage_guest')}
      </div>
      <Show when={props.kind === 'no-storage' && isAdmin()}>
        <Button variant="primary" onClick={() => navigate('/@manage/storages')}>
          {t('files.add_storage')}
        </Button>
      </Show>
      <Show when={writable()}>
        {/* The upload button joins in Task 12. */}
        <Button icon="plus" onClick={() => void runAction('mkdir', buildCtx(undefined, 'blank'))}>
          {t('act.mkdir')}
        </Button>
      </Show>
    </div>
  )
}

import { Show } from 'solid-js'
import { t } from '~/i18n'
import { dir } from '~/state/files'
import { navigate } from '~/state/router'
import { can, isAdmin, Perm } from '~/state/session'
import { Button } from '~/ui/Button'
import { FileIcon } from '~/ui/FileIcon'
import { runAction } from './actions'
import { buildCtx } from './menus'

/** The large grey line drawing of an empty folder (spec §8.6, §6: 灰色线框插图); its colour is the --off token. */
function EmptyFolderArt() {
  return (
    <svg class="empty-art" width="64" height="52" viewBox="0 0 64 52" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">
      <path d="M4 10a3 3 0 0 1 3-3h15l5 5h30a3 3 0 0 1 3 3v30a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" />
      <path d="M4 19h56" />
    </svg>
  )
}

export function EmptyState(props: { kind: 'empty' | 'no-storage' }) {
  const writable = () => props.kind === 'empty' && (can(Perm.Write) || !!dir.data()?.write)
  return (
    <div class="empty">
      <Show when={props.kind === 'empty'} fallback={<FileIcon kind="nas" size={48} />}>
        <EmptyFolderArt />
      </Show>
      <div class="empty-title">
        {props.kind === 'empty' ? t('files.empty') : isAdmin() ? t('files.no_storage') : t('files.no_storage_guest')}
      </div>
      <Show when={props.kind === 'no-storage' && isAdmin()}>
        <Button variant="primary" onClick={() => navigate('/@manage/storages')}>
          {t('files.add_storage')}
        </Button>
      </Show>
      <Show when={writable()}>
        <div class="empty-acts">
          <Button variant="primary" icon="upload" onClick={() => void runAction('upload', buildCtx(undefined, 'blank'))}>
            {t('tool.upload')}
          </Button>
          <Button icon="plus" onClick={() => void runAction('mkdir', buildCtx(undefined, 'blank'))}>
            {t('act.mkdir')}
          </Button>
        </div>
      </Show>
    </div>
  )
}

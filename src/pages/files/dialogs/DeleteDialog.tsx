import { For, Show } from 'solid-js'
import { t } from '~/i18n'
import { Dialog, openModal } from '~/ui/Dialog'

const SHOWN = 6

/** Lists how many items go and the first few names; the confirm button is red. Resolves to whether to go on. */
export function deleteDialog(names: readonly string[]): Promise<boolean> {
  return openModal<boolean>((done) => (
    <Dialog open title={t('act.delete')} danger okText={t('act.delete')} onClose={() => done(false)} onConfirm={() => done(true)}>
      <p class="dlg-msg">{t('ops.delete_msg', { n: names.length })}</p>
      <ul class="dlg-list">
        <For each={names.slice(0, SHOWN)}>{(n) => <li title={n}>{n}</li>}</For>
        <Show when={names.length > SHOWN}>
          <li class="more">{t('ops.delete_more', { n: names.length })}</li>
        </Show>
      </ul>
    </Dialog>
  ))
}

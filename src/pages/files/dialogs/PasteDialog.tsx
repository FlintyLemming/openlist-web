import { createSignal } from 'solid-js'
import { t } from '~/i18n'
import { Dialog, openModal } from '~/ui/Dialog'
import { Radio } from '~/ui/Field'

export type PasteConflict = 'skip' | 'overwrite'

/** The small confirmation after Ctrl/⌘ + V: what happens to names that already exist. Enter confirms. */
export function pasteDialog(o: { mode: 'copy' | 'cut'; count: number }): Promise<PasteConflict | null> {
  return openModal<PasteConflict | null>((done) => {
    const [conflict, setConflict] = createSignal<PasteConflict>('skip')
    return (
      <Dialog
        open
        title={t(o.mode === 'copy' ? 'ops.paste_copy' : 'ops.paste_cut', { n: o.count })}
        onClose={() => done(null)}
        onConfirm={() => done(conflict())}
        okText={t('act.paste')}
      >
        <div class="dlg-group" role="radiogroup" aria-label={t('ops.on_conflict')}>
          <span class="dlg-cap">{t('ops.on_conflict')}</span>
          <Radio name="paste-conflict" label={t('ops.skip')} checked={conflict() === 'skip'} onChange={() => setConflict('skip')} />
          <Radio name="paste-conflict" label={t('ops.overwrite')} checked={conflict() === 'overwrite'} onChange={() => setConflict('overwrite')} />
        </div>
      </Dialog>
    )
  })
}

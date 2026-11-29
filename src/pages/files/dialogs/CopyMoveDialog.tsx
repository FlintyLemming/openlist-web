import { createSignal, Show } from 'solid-js'
import { t } from '~/i18n'
import { Button } from '~/ui/Button'
import { Dialog, openModal } from '~/ui/Dialog'
import { Radio } from '~/ui/Field'
import { FolderTree } from '~/ui/FolderTree'

export interface CopyMoveChoice {
  dst: string
  conflict: 'skip' | 'overwrite' | 'merge'
}

/** Target folder (the same tree as the sidebar) plus what to do with names that already exist; merging is copy-only. */
export function copyMoveDialog(o: { mode: 'copy' | 'move'; initial: string }): Promise<CopyMoveChoice | null> {
  return openModal<CopyMoveChoice | null>((done) => {
    const [dst, setDst] = createSignal(o.initial)
    const [conflict, setConflict] = createSignal<CopyMoveChoice['conflict']>('skip')
    const submit = () => done({ dst: dst(), conflict: conflict() })
    const opt = (v: CopyMoveChoice['conflict'], label: string) => (
      <Radio name="copymove-conflict" label={label} checked={conflict() === v} onChange={() => setConflict(v)} />
    )
    return (
      <Dialog
        open
        title={t(o.mode === 'copy' ? 'tool.copyTo' : 'tool.moveTo')}
        width={440}
        onClose={() => done(null)}
        onConfirm={submit}
        footer={
          <>
            <span class="picker-path" title={dst()}>{dst()}</span>
            <Button onClick={() => done(null)}>{t('common.cancel')}</Button>
            <Button variant="primary" onClick={submit}>{t('common.ok')}</Button>
          </>
        }
      >
        <span class="dlg-cap">{t('ops.target')}</span>
        <div class="picker-tree">
          <FolderTree current={dst()} onSelect={setDst} />
        </div>
        <div class="dlg-group" role="radiogroup" aria-label={t('ops.on_conflict')}>
          <span class="dlg-cap">{t('ops.on_conflict')}</span>
          <div class="dlg-row">
            {opt('skip', t('ops.skip'))}
            {opt('overwrite', t('ops.overwrite'))}
            <Show when={o.mode === 'copy'}>{opt('merge', t('ops.merge'))}</Show>
          </div>
        </div>
      </Dialog>
    )
  })
}

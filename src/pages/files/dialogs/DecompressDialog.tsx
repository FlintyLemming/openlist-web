import { createSignal } from 'solid-js'
import { t } from '~/i18n'
import { Button } from '~/ui/Button'
import { Dialog, openModal } from '~/ui/Dialog'
import { Checkbox, TextInput } from '~/ui/Field'
import { pickFolder } from '~/ui/FolderPicker'

export interface DecompressChoice {
  dst: string
  pass: string
  newDir: boolean
  overwrite: boolean
}

/** Where to extract (default: the current folder), the archive password and the two toggles from spec §8.8. */
export function decompressDialog(o: { name: string; dir: string; initialPass?: string }): Promise<DecompressChoice | null> {
  return openModal<DecompressChoice | null>((done) => {
    const [dst, setDst] = createSignal(o.dir)
    const [pass, setPass] = createSignal(o.initialPass ?? '')
    const [newDir, setNewDir] = createSignal(false)
    const [overwrite, setOverwrite] = createSignal(false)
    const submit = () => done({ dst: dst(), pass: pass(), newDir: newDir(), overwrite: overwrite() })
    return (
      <Dialog open title={`${t('act.decompress')} ${o.name}`} width={460} onClose={() => done(null)} onConfirm={submit} okText={t('act.decompress')}>
        <div class="dlg-label">
          <span>{t('ops.target')}</span>
          <div class="dlg-row">
            <span class="dlg-path" title={dst()}>{dst()}</span>
            <Button onClick={async () => setDst((await pickFolder({ title: t('ops.target'), initial: dst() })) ?? dst())}>{t('ops.choose')}</Button>
          </div>
        </div>
        <label class="dlg-label">
          <span>{t('ops.archive_pass')}</span>
          <TextInput type="password" value={pass()} onInput={setPass} autocomplete="off" />
        </label>
        <div class="dlg-group">
          <Checkbox checked={newDir()} onChange={setNewDir} label={t('ops.to_new_dir')} />
          <Checkbox checked={overwrite()} onChange={setOverwrite} label={t('ops.overwrite_same')} />
        </div>
      </Dialog>
    )
  })
}

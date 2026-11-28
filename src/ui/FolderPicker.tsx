import { createSignal } from 'solid-js'
import { t } from '~/i18n'
import { Button } from './Button'
import { Dialog, openModal } from './Dialog'
import { FolderTree } from './FolderTree'

/** Modal folder chooser; resolves to the chosen path or null when cancelled. */
export function pickFolder(o: { title: string; initial: string }): Promise<string | null> {
  return openModal<string | null>((done) => {
    const [sel, setSel] = createSignal(o.initial)
    return (
      <Dialog
        open
        title={o.title}
        width={420}
        onClose={() => done(null)}
        onConfirm={() => done(sel())}
        okText={t('picker.select')}
        footer={
          <>
            <span class="picker-path" title={sel()}>{sel()}</span>
            <Button onClick={() => done(null)}>{t('common.cancel')}</Button>
            <Button variant="primary" onClick={() => done(sel())}>
              {t('picker.select')}
            </Button>
          </>
        }
      >
        <div class="picker-tree">
          <FolderTree current={sel()} onSelect={setSel} />
        </div>
      </Dialog>
    )
  })
}

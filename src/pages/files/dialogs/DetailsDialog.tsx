import { createSignal, For, onMount, Show } from 'solid-js'
import { fsGet } from '~/api/fs'
import type { FsGetData } from '~/api/types'
import { locale, t, type DictKey } from '~/i18n'
import { fileKind, typeLabel } from '~/lib/filetype'
import { formatDate, formatSize } from '~/lib/format'
import { joinPath } from '~/lib/path'
import { storedPasswordFor } from '~/state/files'
import { Button } from '~/ui/Button'
import { Dialog, openModal } from '~/ui/Dialog'
import { InfoBar, Spinner } from '~/ui/Feedback'

type Row = [label: string, value: string]

function rowsOf(d: FsGetData, path: string, link: string): Row[] {
  const rows: Row[] = [
    [t('col.name'), d.name],
    [t('details.path'), path],
    [t('col.type'), typeLabel(d, (k) => t(k as DictKey))],
  ]
  if (fileKind(d) !== 'folder') rows.push([t('col.size'), d.size < 1024 ? formatSize(d.size) : `${formatSize(d.size)} (${d.size.toLocaleString(locale())} B)`])
  rows.push([t('col.modified'), formatDate(d.modified)], [t('col.created'), formatDate(d.created)])
  if (d.provider) rows.push([t('details.provider'), d.provider])
  for (const [k, v] of Object.entries(d.hash_info ?? {})) rows.push([`${t('details.hash')} ${k}`, v])
  if (link) rows.push([t('details.link'), link])
  return rows
}

/** Details of one item from `/fs/get`; `linkOf` builds the direct link from the fetched object's sign. */
export function detailsDialog(o: { dir: string; name: string; linkOf: (sign: string) => string }): Promise<void> {
  const path = joinPath(o.dir, o.name)
  return openModal<void>((done) => {
    const [data, setData] = createSignal<FsGetData | null>(null)
    const [error, setError] = createSignal('')
    onMount(async () => {
      const r = await fsGet(path, storedPasswordFor(path))
      if (r.code === 200) setData(r.data)
      else if (r.code !== -1) setError(r.message)
    })
    const link = () => {
      const d = data()
      return d && !d.is_dir ? o.linkOf(d.sign) : ''
    }
    return (
      <Dialog open title={t('act.details')} width={480} onClose={() => done()} footer={<Button variant="primary" onClick={() => done()}>{t('common.close')}</Button>}>
        <Show when={data()} fallback={error() ? <InfoBar>{error()}</InfoBar> : <Spinner />}>
          {(d) => (
            <dl class="dtl">
              <For each={rowsOf(d(), path, link())}>
                {([k, v]) => (
                  <>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </>
                )}
              </For>
            </dl>
          )}
        </Show>
      </Dialog>
    )
  })
}

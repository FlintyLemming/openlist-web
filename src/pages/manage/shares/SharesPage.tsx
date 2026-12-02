import { createSignal, For, onCleanup, onMount, Show } from 'solid-js'
import { shareDelete, shareDisable, shareEnable, shareList, type Share } from '~/api/share'
import { appConfig } from '~/config'
import { t } from '~/i18n'
import { copyText } from '~/lib/copytext'
import { formatDate } from '~/lib/format'
import { basename } from '~/lib/path'
import { shareLink, shareText } from '~/lib/share'
import { hrefFor } from '~/state/router'
import { account, isAdmin, me, Perm, permBit } from '~/state/session'
import { Button } from '~/ui/Button'
import { confirmDialog } from '~/ui/Dialog'
import { InfoBar, Spinner, StatusDot } from '~/ui/Feedback'
import { toast } from '~/ui/Toast'
import { tm, type ManageKey } from '../i18n'
import { shareEditDialog } from './ShareEditDialog'
import { deriveShareStatus, type ShareStatus } from './status'

const STATUS_KEY: Record<ShareStatus, ManageKey> = {
  ok: 'shares.st_ok',
  disabled: 'shares.st_disabled',
  expired: 'shares.st_expired',
  limit: 'shares.st_limit',
  empty: 'shares.st_empty',
  no_perm: 'shares.st_no_perm',
}

function summarizeFiles(files: readonly string[] | null | undefined): string {
  const list = files ?? []
  if (!list.length) return '—'
  const first = basename(list[0]!) || '/'
  return list.length === 1 ? first : tm('shares.files_more', { first, n: list.length })
}

export default function SharesPage() {
  const [rows, setRows] = createSignal<Share[]>([])
  const [loading, setLoading] = createSignal(true)
  const [error, setError] = createSignal('')
  const [busyId, setBusyId] = createSignal('')

  let alive = true
  onCleanup(() => {
    alive = false
  })

  const load = async () => {
    const who = account()
    setLoading(true)
    setError('')
    const r = await shareList()
    if (!alive || account() !== who) return
    setLoading(false)
    if (r.code !== 200) {
      setError(r.message || tm('mg.load_failed'))
      return
    }
    setRows(r.data?.content ?? [])
  }

  onMount(() => {
    void load()
  })

  const onNew = async () => {
    if (await shareEditDialog({})) void load()
  }

  const onEdit = async (s: Share) => {
    if (await shareEditDialog({ share: s })) void load()
  }

  const onCopy = async (s: Share) => {
    const link = shareLink(location.origin, appConfig.basePath, s.id)
    const text = shareText(link, s.pwd, (k, p) => t(k, p))
    if (await copyText(text)) toast.success(t('ops.link_copied'))
    else toast.error(t('ops.copy_failed'))
  }

  const onToggle = async (s: Share) => {
    if (busyId()) return
    const who = account()
    setBusyId(s.id)
    const r = s.disabled ? await shareEnable(s.id) : await shareDisable(s.id)
    if (!alive || account() !== who) return
    setBusyId('')
    if (r.code !== 200) return toast.error(r.message || t('ops.failed'))
    void load()
  }

  const onDelete = async (s: Share) => {
    if (busyId()) return
    const ok = await confirmDialog({
      title: tm('shares.delete_title'),
      message: tm('shares.delete_msg', { id: s.id }),
      okText: tm('mg.delete'),
      danger: true,
    })
    if (!ok || !alive) return
    const who = account()
    setBusyId(s.id)
    const r = await shareDelete(s.id)
    if (!alive || account() !== who) return
    setBusyId('')
    if (r.code !== 200) return toast.error(r.message || t('ops.failed'))
    void load()
  }

  const statusOf = (s: Share) =>
    deriveShareStatus(s, new Date(), { username: me()?.username ?? '', canShare: permBit(Perm.Share) })

  return (
    <>
      <div class="bar2 mg-bar" role="toolbar" aria-label={tm('manage.shares')}>
        <Button variant="primary" icon="plus" onClick={() => void onNew()}>
          {tm('shares.new')}
        </Button>
        <span class="sp" />
        <Button icon="refresh" disabled={loading()} onClick={() => void load()}>
          {tm('mg.refresh')}
        </Button>
      </div>

      <Show when={error()}>
        <InfoBar role="alert">{error()}</InfoBar>
      </Show>

      <Show
        when={!loading() || rows().length > 0}
        fallback={
          <div class="fp-center">
            <Spinner />
          </div>
        }
      >
        <Show when={rows().length > 0} fallback={<div class="tt-empty">{tm('shares.empty')}</div>}>
          <div class="mg-table-wrap">
            <table class="mg-table">
              <thead>
                <tr>
                  <th>{tm('shares.col_link')}</th>
                  <th>{tm('shares.col_files')}</th>
                  <th>{tm('shares.col_expires')}</th>
                  <th>{tm('shares.col_pwd')}</th>
                  <th>{tm('shares.col_accessed')}</th>
                  <th>{tm('mg.status')}</th>
                  <th>{tm('mg.remark')}</th>
                  <Show when={isAdmin()}>
                    <th>{tm('shares.col_creator')}</th>
                  </Show>
                  <th>{tm('mg.actions')}</th>
                </tr>
              </thead>
              <tbody>
                <For each={rows()}>
                  {(s) => {
                    const st = () => statusOf(s)
                    const exp = () => (s.expires ? formatDate(s.expires) || tm('shares.never') : tm('shares.never'))
                    const busy = () => busyId() === s.id
                    const files = s.files ?? []
                    return (
                      <tr>
                        <td data-label={tm('shares.col_link')}>
                          <a class="mg-link" href={hrefFor(appConfig.basePath, '/@s/' + s.id)} target="_blank" rel="noopener noreferrer">
                            {s.id}
                          </a>
                        </td>
                        <td data-label={tm('shares.col_files')} title={files.join('\n')}>{summarizeFiles(files)}</td>
                        <td data-label={tm('shares.col_expires')} class="mg-num">{exp()}</td>
                        <td data-label={tm('shares.col_pwd')}>
                          <Show when={s.pwd} fallback={<span class="mg-dim">—</span>}>
                            <code class="mg-code">{s.pwd}</code>
                          </Show>
                        </td>
                        <td data-label={tm('shares.col_accessed')} class="mg-num">
                          {s.accessed} / {s.max_accessed > 0 ? s.max_accessed : '∞'}
                        </td>
                        <td data-label={tm('mg.status')}>
                          <span class={`mg-st ${st() === 'ok' ? 'ok' : st() === 'disabled' ? 'off' : 'bad'}`}>
                            <StatusDot on={st() === 'ok'} hollow={st() === 'disabled'} />
                            <span>{tm(STATUS_KEY[st()])}</span>
                          </span>
                        </td>
                        <td data-label={tm('mg.remark')} title={s.remark || undefined}>{s.remark || <span class="mg-dim">—</span>}</td>
                        <Show when={isAdmin()}>
                          <td data-label={tm('shares.col_creator')}>{s.creator}</td>
                        </Show>
                        <td class="mg-act-cell">
                          <div class="mg-sh-acts">
                            <Button onClick={() => void onCopy(s)}>{tm('shares.copy_link')}</Button>
                            <Button onClick={() => void onEdit(s)}>{tm('mg.edit')}</Button>
                            <Button disabled={busy()} onClick={() => void onToggle(s)}>
                              {s.disabled ? tm('mg.enable') : tm('mg.disable')}
                            </Button>
                            <Button disabled={busy()} onClick={() => void onDelete(s)}>
                              {tm('mg.delete')}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  }}
                </For>
              </tbody>
            </table>
          </div>
        </Show>
      </Show>

      <div class="stat">
        <span>{tm('mg.total_items', { n: rows().length })}</span>
      </div>
    </>
  )
}

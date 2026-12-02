import { createSignal, For, onMount, Show } from 'solid-js'
import type { SshPublicKey } from '~/api/me'
import type { User } from '~/api/types'
import { userSshKeyDelete, userSshKeyList } from '~/api/user'
import { t } from '~/i18n'
import { formatDate } from '~/lib/format'
import { account } from '~/state/session'
import { Button } from '~/ui/Button'
import { confirmDialog, Dialog, openModal } from '~/ui/Dialog'
import { InfoBar, Spinner } from '~/ui/Feedback'
import { toast } from '~/ui/Toast'
import { tm } from '../i18n'

/** Admin modal listing a user's SSH public keys with danger-confirmed deletion (spec §13.3). */
export function userSshKeysDialog(user: Pick<User, 'id' | 'username'>): Promise<void> {
  return openModal<void>((done) => {
    let closed = false
    const [keys, setKeys] = createSignal<SshPublicKey[]>([])
    const [loading, setLoading] = createSignal(true)
    const [error, setError] = createSignal('')
    const [busyId, setBusyId] = createSignal<number | null>(null)

    const close = () => {
      if (closed) return
      closed = true
      done()
    }

    const load = async () => {
      const who = account()
      setLoading(true)
      setError('')
      const r = await userSshKeyList(user.id)
      if (closed || account() !== who) return
      setLoading(false)
      if (r.code === 200) setKeys(r.data?.content ?? [])
      else setError(r.message || tm('mg.load_failed'))
    }

    onMount(() => {
      void load()
    })

    const onDelete = async (k: SshPublicKey) => {
      if (busyId() !== null) return
      const ok = await confirmDialog({
        title: tm('profile.ssh_delete_title'),
        message: tm('profile.ssh_delete_msg', { title: k.title }),
        okText: tm('mg.delete'),
        danger: true,
      })
      if (!ok || closed) return
      const who = account()
      setBusyId(k.id)
      const r = await userSshKeyDelete(k.id)
      if (closed || account() !== who) return
      setBusyId(null)
      if (r.code === 200) {
        toast.success(tm('profile.ssh_deleted'))
        void load()
      } else {
        toast.error(r.message || t('ops.failed'))
      }
    }

    return (
      <Dialog
        open
        width={540}
        title={tm('users.ssh_title', { name: user.username })}
        onClose={close}
        footer={<Button onClick={close}>{t('common.close')}</Button>}
      >
        <Show when={error()}>
          <div class="mg-alert-box mg-alert-danger mg-u-warn">
            <InfoBar role="alert">{error()}</InfoBar>
          </div>
        </Show>
        <Show
          when={!loading() || keys().length > 0}
          fallback={
            <div class="mg-u-spin">
              <Spinner />
            </div>
          }
        >
          <Show when={keys().length > 0} fallback={<p class="mg-muted">{tm('users.ssh_empty')}</p>}>
            <div class="mg-u-ssh">
              <ul class="mg-list">
                <For each={keys()}>
                  {(k) => (
                    <li class="mg-item">
                      <div class="mg-item-main">
                        <span class="mg-item-name">{k.title}</span>
                        <span class="mg-mono">{k.fingerprint}</span>
                        <span class="mg-muted">
                          {tm('profile.ssh_added_at', { time: formatDate(k.added_time) })} ·{' '}
                          {tm('profile.ssh_last_used', { time: formatDate(k.last_used_time) || tm('profile.ssh_never_used') })}
                        </span>
                      </div>
                      <Button disabled={busyId() === k.id} onClick={() => void onDelete(k)}>
                        {tm('mg.delete')}
                      </Button>
                    </li>
                  )}
                </For>
              </ul>
            </div>
          </Show>
        </Show>
      </Dialog>
    )
  })
}

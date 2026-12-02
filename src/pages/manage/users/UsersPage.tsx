import { createEffect, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js'
import type { User } from '~/api/types'
import { userCancel2fa, userDelCache, userDelete, userList } from '~/api/user'
import { t } from '~/i18n'
import { hasBit, PERM_GROUPS, summarizePermissions } from '~/lib/permissions'
import { account, me, refreshMe } from '~/state/session'
import { Button } from '~/ui/Button'
import { confirmDialog } from '~/ui/Dialog'
import { InfoBar, Spinner, StatusDot } from '~/ui/Feedback'
import { toast } from '~/ui/Toast'
import { tm } from '../i18n'
import { permLabel, roleLabel, userDialog } from './UserDialog'
import { userSshKeysDialog } from './UserSshKeysDialog'

function fullPermTitle(u: User): string {
  if (u.role === 2) return tm('users.perm_all')
  const names: string[] = []
  for (const g of PERM_GROUPS) {
    for (const bit of g.bits) {
      if (hasBit(u.permission, bit)) names.push(permLabel(bit))
    }
  }
  return names.length ? names.join(' · ') : tm('mg.none')
}

export default function UsersPage() {
  const [rows, setRows] = createSignal<User[]>([])
  const [loading, setLoading] = createSignal(true)
  const [error, setError] = createSignal('')
  const [busyId, setBusyId] = createSignal<number | null>(null)
  let seq = 0
  let alive = true

  onCleanup(() => {
    alive = false
  })

  const load = async () => {
    const mine = ++seq
    const who = account()
    setLoading(true)
    setError('')
    const r = await userList()
    if (!alive || mine !== seq || account() !== who) return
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
  createEffect(on(account, () => void load(), { defer: true }))

  const onNew = async () => {
    const who = account()
    if ((await userDialog({})) && alive && account() === who) void load()
  }

  const onEdit = async (u: User) => {
    const who = account()
    if ((await userDialog({ user: u })) && alive && account() === who) void load()
  }

  const onCancel2fa = async (u: User) => {
    if (busyId() !== null) return
    const ok = await confirmDialog({
      title: tm('profile.twofa_cancel'),
      message: tm('users.cancel_2fa_msg', { name: u.username }),
      okText: tm('profile.twofa_cancel'),
      danger: true,
    })
    if (!ok || !alive) return
    const who = account()
    setBusyId(u.id)
    const r = await userCancel2fa(u.id)
    if (account() !== who) return
    if (r.code === 200 && u.id === me()?.id) void refreshMe()
    if (!alive) return
    setBusyId(null)
    if (r.code === 200) toast.success(tm('profile.twofa_canceled_ok'))
    else toast.error(r.message || t('ops.failed'))
  }

  const onDelCache = async (u: User) => {
    if (busyId() !== null) return
    const who = account()
    setBusyId(u.id)
    const r = await userDelCache(u.username)
    if (!alive || account() !== who) return
    setBusyId(null)
    if (r.code === 200) toast.success(tm('users.del_cache_ok'))
    else toast.error(r.message || t('ops.failed'))
  }

  const onDelete = async (u: User) => {
    if (busyId() !== null) return
    const ok = await confirmDialog({
      title: tm('mg.confirm_delete'),
      message: tm('users.delete_msg', { name: u.username }),
      okText: tm('mg.delete'),
      danger: true,
    })
    if (!ok || !alive) return
    const who = account()
    setBusyId(u.id)
    const r = await userDelete(u.id)
    if (!alive || account() !== who) return
    setBusyId(null)
    if (r.code === 200) {
      toast.success(tm('users.deleted_ok'))
      void load()
    } else {
      toast.error(r.message || t('ops.failed'))
    }
  }

  const permSummary = (u: User) =>
    summarizePermissions(u, permLabel, {
      all: tm('users.perm_all'),
      none: tm('mg.none'),
      more: (n) => tm('users.perm_more', { n }),
    })

  return (
    <>
      <div class="bar2 mg-bar" role="toolbar" aria-label={tm('manage.users')}>
        <Button variant="primary" icon="plus" onClick={() => void onNew()}>
          {tm('users.new')}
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
        <Show
          when={rows().length > 0}
          fallback={
            <Show when={!error()}>
              <div class="mg-st-empty">{tm('mg.empty')}</div>
            </Show>
          }
        >
          <div class="mg-table-wrap">
            <table class="mg-table">
              <thead>
                <tr>
                  <th>{tm('profile.username')}</th>
                  <th>{tm('users.col_role')}</th>
                  <th>{tm('users.col_base_path')}</th>
                  <th>{tm('users.col_perms')}</th>
                  <th>{tm('mg.status')}</th>
                  <th>{tm('mg.actions')}</th>
                </tr>
              </thead>
              <tbody>
                <For each={rows()}>
                  {(u) => {
                    const busy = () => busyId() === u.id
                    return (
                      <tr>
                        <td data-label={tm('profile.username')} title={u.username}>{u.username}</td>
                        <td data-label={tm('users.col_role')}>{roleLabel(u.role)}</td>
                        <td data-label={tm('users.col_base_path')} class="mg-mono" title={u.base_path}>{u.base_path}</td>
                        <td data-label={tm('users.col_perms')} class="mg-u-perms" title={fullPermTitle(u)}>{permSummary(u)}</td>
                        <td data-label={tm('mg.status')}>
                          <span class={`mg-st ${u.disabled ? 'off' : 'ok'}`}>
                            <StatusDot on={!u.disabled} hollow={u.disabled} />
                            <span>{u.disabled ? tm('mg.disabled') : tm('mg.enabled')}</span>
                          </span>
                        </td>
                        <td class="mg-act-cell">
                          <div class="mg-sh-acts">
                            <Button onClick={() => void onEdit(u)}>{tm('mg.edit')}</Button>
                            <Button disabled={busy()} onClick={() => void onCancel2fa(u)}>
                              {tm('profile.twofa_cancel')}
                            </Button>
                            <Button disabled={busy()} onClick={() => void onDelCache(u)}>
                              {tm('users.del_cache')}
                            </Button>
                            <Button onClick={() => void userSshKeysDialog(u)}>{tm('profile.ssh')}</Button>
                            <Show when={u.role === 0}>
                              <Button disabled={busy()} onClick={() => void onDelete(u)}>
                                {tm('mg.delete')}
                              </Button>
                            </Show>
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

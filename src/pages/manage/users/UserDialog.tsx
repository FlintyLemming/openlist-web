import { createSignal, createUniqueId, For, Show } from 'solid-js'
import type { User } from '~/api/types'
import { userCreate, userUpdate, type UserSave } from '~/api/user'
import { t } from '~/i18n'
import { hasBit, PERM_GROUPS, toggleBit, type PermGroup } from '~/lib/permissions'
import { account, me, Perm, signedOut } from '~/state/session'
import { Button, IconButton } from '~/ui/Button'
import { Dialog, openModal } from '~/ui/Dialog'
import { InfoBar } from '~/ui/Feedback'
import { Checkbox, Select, Switch, TextInput } from '~/ui/Field'
import { toast } from '~/ui/Toast'
import { tm, type ManageKey } from '../i18n'
import { pickServerFolder } from '../path'

const PERM_GROUP_KEY: Record<PermGroup['id'], ManageKey> = {
  browse: 'perm.g_browse',
  transfer: 'perm.g_transfer',
  write: 'perm.g_write',
  webdav: 'perm.g_webdav',
  ftp: 'perm.g_ftp',
  archive: 'perm.g_archive',
}

const PERM_BIT_KEY: Record<Perm, ManageKey> = {
  [Perm.SeeHides]: 'perm.b0',
  [Perm.AccessWithoutPassword]: 'perm.b1',
  [Perm.OfflineDownload]: 'perm.b2',
  [Perm.Write]: 'perm.b3',
  [Perm.Rename]: 'perm.b4',
  [Perm.Move]: 'perm.b5',
  [Perm.Copy]: 'perm.b6',
  [Perm.Remove]: 'perm.b7',
  [Perm.WebdavRead]: 'perm.b8',
  [Perm.WebdavManage]: 'perm.b9',
  [Perm.FtpRead]: 'perm.b10',
  [Perm.FtpManage]: 'perm.b11',
  [Perm.ReadArchives]: 'perm.b12',
  [Perm.Decompress]: 'perm.b13',
  [Perm.Share]: 'perm.b14',
  [Perm.CustomShareId]: 'perm.b15',
}

export function permLabel(bit: Perm): string {
  return tm(PERM_BIT_KEY[bit])
}

export function roleLabel(role: number): string {
  if (role === 2) return tm('users.role_admin')
  if (role === 1) return tm('users.role_guest')
  return tm('users.role_general')
}

/** Modal dialog for creating or editing a user in `/@manage/users` (spec §13.3, Task 33). */
export function userDialog(o: { user?: User }): Promise<boolean> {
  return openModal<boolean>((done) => {
    let closed = false
    const existing = o.user
    const isEdit = !!existing
    const role = existing?.role ?? 0
    const isGuestUser = role === 1
    const isAdminUser = role === 2
    const isSelf = () => isEdit && me()?.id === existing.id

    const [username, setUsername] = createSignal(existing?.username ?? '')
    const [password, setPassword] = createSignal('')
    const [showPwd, setShowPwd] = createSignal(false)
    const [basePath, setBasePath] = createSignal(existing?.base_path || '/')
    const [permission, setPermission] = createSignal(existing?.permission ?? 0)
    const [disabled, setDisabled] = createSignal(existing?.disabled ?? false)
    const [allowLdap, setAllowLdap] = createSignal(existing ? (existing.allow_ldap ?? true) : true)
    const [busy, setBusy] = createSignal(false)
    const [error, setError] = createSignal('')

    const uid = createUniqueId()
    const fid = (k: string) => `${uid}-${k}`

    const close = (changed: boolean) => {
      if (closed) return
      closed = true
      done(changed)
    }

    const roleOptions = () => [
      { value: '0', label: tm('users.role_general') },
      { value: '1', label: tm('users.role_guest') },
      { value: '2', label: tm('users.role_admin') },
    ]

    const basePathValid = () => basePath().trim().startsWith('/')
    const basePathBad = () => basePath().trim() !== '' && !basePathValid()
    const canSubmit = () => !busy() && (isGuestUser || username().trim() !== '') && basePathValid()

    const pickBase = async () => {
      const picked = await pickServerFolder({
        title: tm('shares.pick_folder'),
        initial: basePath().trim() || '/',
        base: me()?.base_path ?? '/',
      })
      if (closed || !picked) return
      setBasePath(picked)
      setError('')
    }

    const submit = async () => {
      if (!canSubmit()) return
      const who = account()
      const editingSelf = isSelf()
      setBusy(true)
      setError('')
      const payload: UserSave = {
        id: existing?.id ?? 0,
        username: isGuestUser ? existing!.username : username().trim(),
        password: isGuestUser ? '' : password(),
        base_path: basePath().trim(),
        role,
        permission: permission(),
        disabled: isAdminUser ? existing!.disabled : disabled(),
        sso_id: existing?.sso_id ?? '',
        allow_ldap: allowLdap(),
      }
      const r = existing ? await userUpdate(payload) : await userCreate(payload)
      if (closed || account() !== who) return
      setBusy(false)
      if (r.code !== 200) {
        setError(r.message || t('ops.failed'))
        return
      }
      if (editingSelf) {
        toast.success(tm('users.updated_relogin'))
        close(false)
        signedOut({ replace: true, redirect: '/@manage/users' })
        return
      }
      toast.success(existing ? tm('mg.saved') : tm('users.created_ok'))
      close(true)
    }

    return (
      <Dialog
        open
        width={560}
        title={isEdit ? tm('users.edit_title') : tm('users.new')}
        onClose={() => close(false)}
        onConfirm={() => void submit()}
        okDisabled={!canSubmit()}
      >
        <Show when={isEdit}>
          <div class="mg-alert-box mg-alert-warning mg-u-warn">
            <InfoBar>
              {tm('users.edit_warn')}
              <Show when={isSelf()}>{' '}{tm('users.edit_self_warn')}</Show>
            </InfoBar>
          </div>
        </Show>

        <Show when={error()}>
          <div class="mg-alert-box mg-alert-danger mg-u-warn">
            <InfoBar role="alert">{error()}</InfoBar>
          </div>
        </Show>

        <div class="dlg-row">
          <div class="dlg-label">
            <label for={fid('user')}>{tm('profile.username')}</label>
            <TextInput
              id={fid('user')}
              value={username()}
              disabled={busy() || isGuestUser}
              autocomplete="off"
              onInput={(v) => { setUsername(v); setError('') }}
            />
          </div>
          <div class="dlg-label">
            <label for={fid('role')}>{tm('users.col_role')}</label>
            <Select id={fid('role')} value={String(role)} options={roleOptions()} disabled onChange={() => {}} />
          </div>
        </div>
        <Show when={isEdit}>
          <div class="dlg-note">{tm('users.role_readonly')}</div>
        </Show>

        <div class="dlg-label">
          <label for={fid('pwd')}>{tm('users.password')}</label>
          <div class="mg-row">
            <TextInput
              id={fid('pwd')}
              type={showPwd() ? 'text' : 'password'}
              value={password()}
              disabled={busy() || isGuestUser}
              placeholder={isEdit ? tm('profile.password_hint') : undefined}
              autocomplete="new-password"
              onInput={(v) => { setPassword(v); setError('') }}
            />
            <IconButton
              icon={showPwd() ? 'eye-off' : 'eye'}
              label={showPwd() ? tm('mg.hide_secret') : tm('mg.show_secret')}
              disabled={busy() || isGuestUser}
              onClick={() => setShowPwd((v) => !v)}
            />
          </div>
        </div>

        <div class="dlg-label">
          <label for={fid('base')}>{tm('users.col_base_path')}</label>
          <div class="mg-row">
            <TextInput
              id={fid('base')}
              mono
              value={basePath()}
              disabled={busy()}
              aria-invalid={basePathBad() ? 'true' : undefined}
              onInput={(v) => { setBasePath(v); setError('') }}
            />
            <Button disabled={busy()} onClick={() => void pickBase()}>{tm('mg.choose')}</Button>
          </div>
          <Show when={basePathBad()}>
            <div class="mg-field-err" role="alert">{tm('users.base_path_slash')}</div>
          </Show>
        </div>

        <div class="mg-u-sw">
          <Switch checked={disabled()} disabled={busy() || isAdminUser} label={tm('users.disabled')} onChange={setDisabled} />
          <Switch checked={allowLdap()} disabled={busy()} label={tm('users.allow_ldap')} onChange={setAllowLdap} />
        </div>
        <Show when={isAdminUser}>
          <div class="dlg-note">{tm('users.admin_no_disable')}</div>
        </Show>

        <div class="dlg-label">
          <span>{tm('users.col_perms')}</span>
          <div class="mg-u-pgrid">
            <For each={PERM_GROUPS}>
              {(group) => (
                <div class="mg-u-pgrp">
                  <div class="mg-u-pgrp-t">{tm(PERM_GROUP_KEY[group.id])}</div>
                  <For each={group.bits}>
                    {(bit) => (
                      <Checkbox
                        checked={hasBit(permission(), bit)}
                        disabled={busy()}
                        label={permLabel(bit)}
                        onChange={(on) => setPermission((m) => toggleBit(m, bit, on))}
                      />
                    )}
                  </For>
                </div>
              )}
            </For>
          </div>
        </div>
      </Dialog>
    )
  })
}

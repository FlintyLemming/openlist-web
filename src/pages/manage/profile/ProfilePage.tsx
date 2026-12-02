import { createEffect, createSignal, createUniqueId, on, onCleanup, onMount, Show } from 'solid-js'
import { meUpdate } from '~/api/me'
import { appConfig } from '~/config'
import { loc, navigate } from '~/state/router'
import { account, me, refreshMe, setting, settingBool, signedOut } from '~/state/session'
import { Button, IconButton } from '~/ui/Button'
import { confirmDialog } from '~/ui/Dialog'
import { InfoBar, StatusDot } from '~/ui/Feedback'
import { TextInput } from '~/ui/Field'
import { toast } from '~/ui/Toast'
import { setDirtyGuard } from '../context'
import { tm } from '../i18n'
import { SecurityCards } from './SecurityCards'

export function passkeyRegisterSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext === true &&
    typeof PublicKeyCredential !== 'undefined' &&
    typeof PublicKeyCredential.parseCreationOptionsFromJSON === 'function'
  )
}

const apiOrigin = () => new URL(appConfig.apiBase, location.origin).origin

function allowedSsoOrigins(): string[] {
  const out = [apiOrigin()]
  const extra = setting('sso_postmessage_origin').trim()
  if (extra) {
    try {
      const origin = new URL(extra).origin
      if (origin && !out.includes(origin)) out.push(origin)
    } catch {
      // ignore invalid configured origin
    }
  }
  return out
}

export function acceptSsoBindMessage(
  e: { origin: string; data: unknown },
  allowedOrigins: readonly string[],
): string | null {
  if (!e.origin || !allowedOrigins.includes(e.origin)) return null
  const d = e.data
  if (typeof d !== 'object' || d === null) return null
  const id = (d as { sso_id?: unknown }).sso_id
  return typeof id === 'string' && id !== '' ? id : null
}

export default function ProfilePage(props?: { openUrl?: (url: string) => void; goUrl?: (url: string) => void }) {
  const pwdId = createUniqueId()
  const [username, setUsername] = createSignal(me()?.username ?? '')
  const [password, setPassword] = createSignal('')
  const [confirm, setConfirm] = createSignal('')
  const [showPwd, setShowPwd] = createSignal(false)
  const [accErr, setAccErr] = createSignal('')
  const [saving, setSaving] = createSignal(false)
  const [ssoBusy, setSsoBusy] = createSignal(false)

  createEffect(
    on(
      account,
      () => {
        setUsername(me()?.username ?? '')
        setPassword('')
        setConfirm('')
        setAccErr('')
      },
      { defer: true },
    ),
  )

  const changed = () => username().trim() !== (me()?.username ?? '') || password() !== '' || confirm() !== ''
  const canSave = () => !saving() && changed() && username().trim() !== ''

  setDirtyGuard(async () => {
    if (!changed()) return true
    return confirmDialog({
      title: tm('mg.unsaved_title'),
      message: tm('mg.unsaved_msg'),
      okText: tm('mg.discard'),
      danger: true,
    })
  })

  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (!changed()) return
    e.preventDefault()
    e.returnValue = ''
  }
  window.addEventListener('beforeunload', onBeforeUnload)
  onCleanup(() => {
    setDirtyGuard(null)
    window.removeEventListener('beforeunload', onBeforeUnload)
  })

  const submitAccount = async (e: Event) => {
    e.preventDefault()
    const cur = me()
    if (!cur || !canSave()) return
    if (password() !== confirm()) {
      setAccErr(tm('profile.password_mismatch'))
      return
    }
    const who = account()
    setSaving(true)
    setAccErr('')
    try {
      const r = await meUpdate({
        username: username().trim(),
        password: password(),
        sso_id: cur.sso_id ?? '',
      })
      if (account() !== who) return
      if (r.code === 200) {
        toast.success(tm('profile.updated_relogin'))
        signedOut({ replace: true, redirect: '/@manage' })
      } else {
        setAccErr(r.message || tm('mg.load_failed'))
      }
    } finally {
      if (account() === who) setSaving(false)
    }
  }

  const applySso = async (ssoId: string) => {
    const cur = me()
    if (!cur || ssoBusy()) return
    const who = account()
    setSsoBusy(true)
    try {
      const r = await meUpdate({ username: cur.username, password: '', sso_id: ssoId })
      if (account() !== who) return
      if (r.code === 200) {
        await refreshMe()
        if (account() === who) toast.success(ssoId ? tm('profile.sso_bound_ok') : tm('profile.sso_unbound_ok'))
      } else {
        toast.error(r.message || tm('mg.load_failed'))
      }
    } finally {
      if (account() === who) setSsoBusy(false)
    }
  }

  const startSsoBind = () => {
    const url = `${appConfig.apiBase}/api/auth/sso?method=get_sso_id`
    if (settingBool('sso_compatibility_mode')) {
      ;(props?.goUrl ?? ((u) => (location.href = u)))(url)
    } else {
      ;(props?.openUrl ?? ((u) => window.open(u, 'authPopup', 'width=500,height=600')))(url)
    }
  }

  const unbindSso = async () => {
    const ok = await confirmDialog({
      title: tm('profile.sso_unbind_title'),
      message: tm('profile.sso_unbind_msg'),
      okText: tm('profile.sso_unbind'),
      danger: true,
    })
    if (ok) await applySso('')
  }

  onMount(() => {
    const onMessage = (e: MessageEvent) => {
      const proof = acceptSsoBindMessage(e, allowedSsoOrigins())
      if (proof) void applySso(proof)
    }
    window.addEventListener('message', onMessage)
    onCleanup(() => window.removeEventListener('message', onMessage))

    const proof = loc().query.get('sso_id')
    if (proof) {
      navigate('/@manage', { replace: true })
      void applySso(proof)
    }
  })

  return (
    <>
      <div class="mg-head">
        <h1 class="mg-title">{tm('manage.profile')}</h1>
      </div>

      <section class="mg-card">
        <h2 class="mg-card-title">{tm('profile.account')}</h2>
        <form class="mg-fields" onSubmit={(e) => void submitAccount(e)}>
          <label class="mg-field">
            <span>{tm('profile.username')}</span>
            <TextInput
              value={username()}
              onInput={(v) => {
                setUsername(v)
                setAccErr('')
              }}
              autocomplete="username"
              name="username"
            />
          </label>
          <div class="mg-field">
            <label for={pwdId}>{tm('profile.new_password')}</label>
            <div class="mg-row">
              <TextInput
                id={pwdId}
                type={showPwd() ? 'text' : 'password'}
                value={password()}
                onInput={(v) => {
                  setPassword(v)
                  setAccErr('')
                }}
                placeholder={tm('profile.password_hint')}
                autocomplete="new-password"
                name="new-password"
              />
              <IconButton
                icon={showPwd() ? 'eye-off' : 'eye'}
                label={showPwd() ? tm('mg.hide_secret') : tm('mg.show_secret')}
                onClick={() => setShowPwd((v) => !v)}
              />
            </div>
          </div>
          <label class="mg-field">
            <span>{tm('profile.confirm_password')}</span>
            <TextInput
              type={showPwd() ? 'text' : 'password'}
              value={confirm()}
              onInput={(v) => {
                setConfirm(v)
                setAccErr('')
              }}
              placeholder={tm('profile.password_hint')}
              autocomplete="new-password"
              name="confirm-password"
            />
          </label>
          <Show when={accErr()}>
            <InfoBar role="alert">{accErr()}</InfoBar>
          </Show>
          <div class="mg-acts">
            <Button type="submit" variant="primary" disabled={!canSave()}>
              {tm('mg.save')}
            </Button>
            <span class="mg-muted">{tm('profile.relogin_hint')}</span>
          </div>
        </form>
      </section>

      <SecurityCards canRegisterPasskey={passkeyRegisterSupported} />

      <Show when={settingBool('sso_login_enabled')}>
        <section class="mg-card">
          <div class="mg-card-head">
            <h2 class="mg-card-title">{tm('profile.sso')}</h2>
            <Show
              when={me()?.sso_id}
              fallback={
                <Button icon="link" disabled={ssoBusy()} onClick={startSsoBind}>
                  {tm('profile.sso_bind')}
                </Button>
              }
            >
              <Button variant="danger" disabled={ssoBusy()} onClick={() => void unbindSso()}>
                {tm('profile.sso_unbind')}
              </Button>
            </Show>
          </div>
          <span class="mg-st">
            <StatusDot on={!!me()?.sso_id} />
            {me()?.sso_id ? tm('profile.sso_bound') : tm('profile.sso_unbound')}
          </span>
        </section>
      </Show>
    </>
  )
}

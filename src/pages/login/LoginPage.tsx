import { createSignal, onCleanup, onMount, Show } from 'solid-js'
import { fetchMeAs, loginHash, loginLdap } from '~/api/auth'
import { appConfig } from '~/config'
import { t } from '~/i18n'
import { LocaleToggle } from '~/i18n/LocaleToggle'
import { readJSON, removeKey, writeJSON } from '~/lib/storage'
import { reboot } from '~/shell/bootstate'
import { hrefFor, loc } from '~/state/router'
import { isGuest, me, resetAccount, setToken, setting, settingBool } from '~/state/session'
import { narrow } from '~/state/viewport'
import { Button } from '~/ui/Button'
import { confirmDialog } from '~/ui/Dialog'
import { Checkbox, Switch, TextInput } from '~/ui/Field'
import { InfoBar } from '~/ui/Feedback'
import { AuthCard } from './AuthCard'
import { acceptSsoMessage, goRedirect, hashPassword, interpretLogin, ssoButton } from './flow'
import { conditionalAvailable, passkeyLogin, passkeySupported } from './passkey'

const USERNAME_KEY = 'olw.username'
const apiOrigin = () => new URL(appConfig.apiBase, location.origin).origin
const isCoarsePointer = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

export function LoginPage() {
  const saved = readJSON<string>(USERNAME_KEY, '')
  const [username, setUsername] = createSignal(saved)
  const [password, setPassword] = createSignal('')
  const [otp, setOtp] = createSignal('')
  const [needOtp, setNeedOtp] = createSignal(false)
  const [remember, setRemember] = createSignal(saved !== '')
  const [ldap, setLdap] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal('')
  let otpEl: HTMLInputElement | undefined
  let passkeyAbort: AbortController | null = null

  // A new sign-in starts clean: nothing the guest or a previous account left in this tab carries over.
  const finish = async (token: string) => {
    resetAccount()
    setToken(token)
    await reboot()
    goRedirect(loc().query)
  }

  const submit = async (e: Event) => {
    e.preventDefault()
    if (busy() || !username() || !password()) return
    setBusy(true)
    setError('')
    try {
      const body = { username: username(), otp_code: otp() }
      const resp = ldap()
        ? await loginLdap({ ...body, password: password() })
        : await loginHash({ ...body, password: await hashPassword(password()) })
      const out = interpretLogin(resp)
      if (out.kind === 'ok') {
        if (remember()) writeJSON(USERNAME_KEY, username())
        else removeKey(USERNAME_KEY)
        await finish(out.token)
      } else if (out.kind === 'need-otp') {
        setNeedOtp(true)
        setError(otp() ? resp.message : t('login.otp_required'))
        queueMicrotask(() => otpEl?.focus())
      } else if (out.kind === 'too-many') setError(t('login.too_many'))
      else setError(resp.code === 0 ? t('common.network_error') : out.message || t('ops.failed'))
    } finally {
      setBusy(false)
    }
  }

  const runPasskey = async (conditional: boolean) => {
    if (!conditional && !passkeySupported()) {
      setError(t('login.passkey_unsupported'))
      return
    }
    passkeyAbort?.abort()
    const ctl = new AbortController()
    passkeyAbort = ctl
    if (!conditional) setError('')
    const r = await passkeyLogin(conditional ? '' : username(), conditional, ctl.signal)
    if (r.kind === 'ok') await finish(r.token)
    else if (r.kind === 'error' && !ctl.signal.aborted) setError(r.message)
  }

  const onSsoMessage = (e: MessageEvent) => {
    const tok = acceptSsoMessage(e, apiOrigin())
    if (tok) void finish(tok)
  }
  const sso = () => {
    const url = appConfig.apiBase + '/api/auth/sso?method=sso_get_token'
    if (settingBool('sso_compatibility_mode') || narrow() || isCoarsePointer()) {
      location.href = url
      return
    }
    const popup = window.open(url, 'authPopup', 'width=500,height=600')
    if (!popup) location.href = url
  }

  /**
   * `?token=` is the SSO callback, which comes while nobody is signed in. Someone who is signed in is never switched to
   * another account by a link (from a README, say) without being asked (F29); a token the backend refuses is ignored.
   */
  const takeToken = async (tok: string) => {
    const cur = me()
    if (!cur || isGuest()) return finish(tok)
    const r = await fetchMeAs(tok)
    const next = r.code === 200 && r.data ? r.data : null
    if (next?.id === cur.id) return finish(tok)
    const ok = next && (await confirmDialog({
      title: t('login.switch_title'),
      message: t('login.switch_msg', { cur: cur.username, next: next.username }),
      okText: t('login.switch_ok'),
    }))
    if (ok) return finish(tok)
    goRedirect(loc().query) // stays signed in as before
  }

  onMount(() => {
    const tok = loc().query.get('token')
    if (tok) return void takeToken(tok)
    if (me() && !isGuest()) return goRedirect(loc().query)
    window.addEventListener('message', onSsoMessage)
    if (settingBool('webauthn_login_enabled') && passkeySupported()) {
      void conditionalAvailable().then((ok) => {
        if (ok) void runPasskey(true)
      })
    }
  })
  onCleanup(() => {
    window.removeEventListener('message', onSsoMessage)
    passkeyAbort?.abort()
  })

  const allowAutoFocus = !isCoarsePointer()

  return (
    <AuthCard title={t('login.title')} siteTitle={setting('site_title') || 'OpenList'}>
      <form class="auth-form" onSubmit={submit}>
        <TextInput
          value={username()}
          onInput={setUsername}
          placeholder={t('login.username')}
          aria-label={t('login.username')}
          autocomplete="username webauthn"
          name="username"
          autofocus={allowAutoFocus && saved === ''}
        />
        <TextInput
          type="password"
          value={password()}
          onInput={setPassword}
          placeholder={t('login.password')}
          aria-label={t('login.password')}
          autocomplete="current-password"
          name="password"
          autofocus={allowAutoFocus && saved !== ''}
        />
        <Show when={needOtp()}>
          <TextInput
            ref={(el) => (otpEl = el)}
            value={otp()}
            onInput={setOtp}
            placeholder={t('login.otp')}
            aria-label={t('login.otp')}
            autocomplete="one-time-code"
            inputmode="numeric"
            name="otp"
          />
        </Show>
        <Show when={settingBool('ldap_login_enabled')}>
          <Switch checked={ldap()} onChange={setLdap} label={t('login.ldap')} />
          <Show when={ldap() && setting('ldap_login_tips')}>
            <div class="auth-hint">{setting('ldap_login_tips')}</div>
          </Show>
        </Show>
        <Checkbox checked={remember()} onChange={setRemember} label={t('login.remember')} />
        <Show when={error()}>
          <InfoBar role="alert">{error()}</InfoBar>
        </Show>
        <Button type="submit" variant="primary" class="auth-submit" disabled={busy() || !username() || !password()}>
          {t('login.submit')}
        </Button>
      </form>
      <div class="auth-alt">
        <Show when={settingBool('webauthn_login_enabled')}>
          <Button class="auth-wide" icon="lock" onClick={() => void runPasskey(false)}>
            {t('login.passkey')}
          </Button>
        </Show>
        <Show when={settingBool('sso_login_enabled')}>
          <Button class="auth-wide" icon={ssoButton(setting('sso_login_platform')).icon} onClick={sso}>
            {t(ssoButton(setting('sso_login_platform')).label)}
          </Button>
        </Show>
        <Show when={isGuest()}>
          <a
            class="auth-guest"
            href={hrefFor(appConfig.basePath, '/')}
            onClick={(e) => {
              e.preventDefault()
              resetAccount()
              goRedirect(loc().query)
            }}
          >
            {t('login.guest')}
          </a>
        </Show>
      </div>
      <div class="auth-foot">
        <LocaleToggle />
      </div>
    </AuthCard>
  )
}

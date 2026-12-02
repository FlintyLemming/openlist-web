import { createSignal, createUniqueId, onMount, Show } from 'solid-js'
import { initSetup, loginHash } from '~/api/auth'
import { t } from '~/i18n'
import { LocaleToggle } from '~/i18n/LocaleToggle'
import { bootInfo, reboot } from '~/shell/bootstate'
import { navigate } from '~/state/router'
import { resetAccount, setToken, setting } from '~/state/session'
import { Button } from '~/ui/Button'
import { InfoBar } from '~/ui/Feedback'
import { TextInput } from '~/ui/Field'
import { AuthCard } from './AuthCard'
import { hashPassword, interpretLogin } from './flow'

const isCoarsePointer = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

export function InitPage() {
  const [siteTitle, setSiteTitle] = createSignal('OpenList')
  const [username, setUsername] = createSignal('admin')
  const [password, setPassword] = createSignal('')
  const [confirm, setConfirm] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal('')

  onMount(() => {
    if (bootInfo().initialized) navigate('/', { replace: true })
  })

  const tooShort = () => password().length > 0 && password().length < 4
  const mismatch = () => confirm() !== '' && confirm() !== password()
  const shortId = createUniqueId()
  const hintId = createUniqueId()
  // The backend hashes the plain password itself and rejects anything under 4 characters.
  const valid = () => !!username() && password().length >= 4 && password() === confirm()
  const allowAutoFocus = !isCoarsePointer()

  const submit = async (e: Event) => {
    e.preventDefault()
    if (busy() || !valid()) return
    setBusy(true)
    setError('')
    try {
      const r = await initSetup({ username: username(), password: password(), site_title: siteTitle() })
      if (r.code !== 200) return setError(r.message)
      const out = interpretLogin(await loginHash({ username: username(), password: await hashPassword(password()), otp_code: '' }))
      if (out.kind === 'ok') {
        resetAccount()
        setToken(out.token)
      }
      await reboot()
      navigate(out.kind === 'ok' ? '/' : '/@login', { replace: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard title={t('init.title')} siteTitle={setting('site_title') || 'OpenList'}>
      <form class="auth-form" onSubmit={submit}>
        <TextInput value={siteTitle()} onInput={setSiteTitle} placeholder={t('init.site_title')} aria-label={t('init.site_title')} />
        <TextInput
          value={username()}
          onInput={setUsername}
          placeholder={t('init.admin_username')}
          aria-label={t('init.admin_username')}
          autocomplete="username"
        />
        <TextInput
          type="password"
          value={password()}
          onInput={setPassword}
          placeholder={t('init.password')}
          aria-label={t('init.password')}
          aria-invalid={tooShort() ? 'true' : undefined}
          aria-describedby={tooShort() ? shortId : undefined}
          autocomplete="new-password"
          autofocus={allowAutoFocus}
        />
        <Show when={tooShort()}>
          <div id={shortId} class="auth-hint auth-hint-error" role="alert">
            {t('init.password') === '密码' ? '密码至少需要 4 个字符' : 'Password must be at least 4 characters'}
          </div>
        </Show>
        <TextInput
          type="password"
          value={confirm()}
          onInput={setConfirm}
          placeholder={t('init.confirm')}
          aria-label={t('init.confirm')}
          aria-invalid={mismatch() ? 'true' : undefined}
          aria-describedby={mismatch() ? hintId : undefined}
          autocomplete="new-password"
        />
        <Show when={mismatch()}>
          <div id={hintId} class="auth-hint auth-hint-error" role="alert">
            {t('init.mismatch')}
          </div>
        </Show>
        <Show when={error()}>
          <InfoBar role="alert">{error()}</InfoBar>
        </Show>
        <Button type="submit" variant="primary" class="auth-submit" disabled={busy() || !valid()}>
          {t('init.submit')}
        </Button>
      </form>
      <div class="auth-foot">
        <LocaleToggle />
      </div>
    </AuthCard>
  )
}

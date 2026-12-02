import { createEffect, createSignal, on, onCleanup, Show } from 'solid-js'
import { settingGet, settingResetToken } from '~/api/admin'
import { copyText } from '~/lib/copytext'
import { account } from '~/state/session'
import { Button, IconButton } from '~/ui/Button'
import { confirmDialog } from '~/ui/Dialog'
import { InfoBar } from '~/ui/Feedback'
import { toast } from '~/ui/Toast'
import { tm } from '../i18n'

const MASK = '••••••••••••••••••••••••'

export function ApiTokenCard() {
  const [tokenVal, setTokenVal] = createSignal('')
  const [revealed, setRevealed] = createSignal(false)
  const [loading, setLoading] = createSignal(true)
  const [resetting, setResetting] = createSignal(false)
  const [error, setError] = createSignal('')

  let alive = true
  let loadSeq = 0
  onCleanup(() => {
    alive = false
  })

  async function load(): Promise<void> {
    const mine = ++loadSeq
    const who = account()
    setLoading(true)
    setError('')
    setRevealed(false)
    const r = await settingGet('token')
    if (!alive || mine !== loadSeq || account() !== who) return
    setLoading(false)
    if (r.code === 200 && r.data) {
      setTokenVal(r.data.value)
    } else {
      setTokenVal('')
      setError(r.message || tm('mg.load_failed'))
    }
  }

  createEffect(on(account, () => void load()))

  async function onCopy(): Promise<void> {
    const v = tokenVal()
    if (!v) return
    if (await copyText(v)) toast.success(tm('mg.copied'))
  }

  async function onReset(): Promise<void> {
    if (resetting()) return
    const ok = await confirmDialog({
      title: tm('settings.reset_token_title'),
      message: tm('settings.reset_token_msg'),
      okText: tm('settings.reset_token'),
      danger: true,
    })
    if (!ok || !alive) return
    const who = account()
    setResetting(true)
    setError('')
    try {
      const r = await settingResetToken()
      if (!alive || account() !== who) return
      if (r.code === 200 && typeof r.data === 'string') {
        setTokenVal(r.data)
        toast.success(tm('settings.token_reset_ok'))
      } else {
        toast.error(r.message || tm('mg.load_failed'))
      }
    } finally {
      if (alive && account() === who) setResetting(false)
    }
  }

  return (
    <section class="mg-card">
      <div class="mg-card-head">
        <h2 class="mg-card-title">{tm('settings.api_token')}</h2>
      </div>
      <p class="mg-muted">{tm('settings.api_token_hint')}</p>

      <Show when={error()}>
        {(msg) => (
          <div class="mg-alert-box mg-alert-danger">
            <InfoBar role="alert">{msg()}</InfoBar>
          </div>
        )}
      </Show>

      <div class="mg-acts mg-tok-row">
        <code class="mg-code mg-tok-val">
          {loading() ? '…' : tokenVal() ? (revealed() ? tokenVal() : MASK) : tm('mg.empty')}
        </code>
        <IconButton
          icon={revealed() ? 'eye-off' : 'eye'}
          label={revealed() ? tm('mg.hide_secret') : tm('mg.show_secret')}
          disabled={loading() || !tokenVal()}
          onClick={() => setRevealed((v) => !v)}
        />
        <Button disabled={loading() || !tokenVal()} onClick={() => void onCopy()}>
          {tm('mg.copy')}
        </Button>
        <Button variant="danger" disabled={loading() || resetting()} onClick={() => void onReset()}>
          {tm('settings.reset_token')}
        </Button>
      </div>
    </section>
  )
}

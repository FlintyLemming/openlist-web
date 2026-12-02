import { createEffect, createSignal, Show } from 'solid-js'
import { t } from '~/i18n'
import { Button } from '~/ui/Button'
import { TextInput } from '~/ui/Field'
import { Icon } from '~/ui/Icon'

export interface PasswordPromptText {
  title: string
  label: string
  wrong: string
  submit: string
}

/** `onSubmit` resolves once the reload finished; this prompt then stays mounted only if the password was rejected. */
export function PasswordPrompt(props: { onSubmit: (pwd: string) => Promise<void>; text?: PasswordPromptText; wrong?: boolean }) {
  const [pwd, setPwd] = createSignal('')
  const [wrong, setWrong] = createSignal(false)
  const [cleared, setCleared] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  createEffect(() => {
    if (props.wrong) setCleared(false)
  })
  const label = () => props.text?.label ?? t('files.password_label')
  const submit = async (e: Event) => {
    e.preventDefault()
    if (!pwd() || busy()) return
    setBusy(true)
    setWrong(false)
    setCleared(false)
    await props.onSubmit(pwd())
    setBusy(false)
    setWrong(true)
    setPwd('')
  }
  return (
    <form class="empty empty-pwd" onSubmit={submit}>
      <Icon name="lock" size={32} />
      <div class="empty-title">{props.text?.title ?? t('files.password_title')}</div>
      <TextInput
        type="password"
        autofocus
        value={pwd()}
        onInput={(v) => {
          setPwd(v)
          if (wrong()) setWrong(false)
          if (!cleared()) setCleared(true)
        }}
        placeholder={label()}
        aria-label={label()}
        autocomplete="off"
      />
      <Show when={(props.wrong && !cleared()) || wrong()}>
        <div class="empty-error" role="alert">{props.text?.wrong ?? t('files.password_wrong')}</div>
      </Show>
      <Button variant="primary" type="submit" disabled={busy() || !pwd()}>
        {props.text?.submit ?? t('files.password_submit')}
      </Button>
    </form>
  )
}

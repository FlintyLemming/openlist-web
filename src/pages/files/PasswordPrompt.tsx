import { createSignal, Show } from 'solid-js'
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
  const [busy, setBusy] = createSignal(false)
  const submit = async (e: Event) => {
    e.preventDefault()
    if (!pwd() || busy()) return
    setBusy(true)
    setWrong(false)
    await props.onSubmit(pwd())
    setBusy(false)
    setWrong(true)
    setPwd('')
  }
  return (
    <form class="empty" onSubmit={submit}>
      <Icon name="lock" size={32} />
      <div class="empty-title">{props.text?.title ?? t('files.password_title')}</div>
      <TextInput type="password" autofocus value={pwd()} onInput={setPwd} aria-label={props.text?.label ?? t('files.password_label')} autocomplete="off" />
      <Show when={props.wrong || wrong()}>
        <div class="empty-error" role="alert">{props.text?.wrong ?? t('files.password_wrong')}</div>
      </Show>
      <Button variant="primary" type="submit" disabled={busy() || !pwd()}>
        {props.text?.submit ?? t('files.password_submit')}
      </Button>
    </form>
  )
}

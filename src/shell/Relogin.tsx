import { createEffect, createSignal, onCleanup, Show } from 'solid-js'
import { Portal } from 'solid-js/web'
import { fetchMeAs } from '~/api/auth'
import { appConfig } from '~/config'
import { t } from '~/i18n'
import { pageFolder } from '~/pages/files/location'
import { dir } from '~/state/files'
import { hrefFor } from '~/state/router'
import { accountOf, adoptToken, me, relogin, resetAccount, signedOut, unsavedWork } from '~/state/session'
import { Icon } from '~/ui/Icon'
import { reboot } from './bootstate'

/**
 * The session ended (401) while the text editor held unsaved edits, so the page stayed (F32). This says so and offers a
 * sign-in in a new tab; when that tab signs in as this tab's account, this one takes its token over and the edits can be
 * saved. Once the edits are saved or given up there is nothing left to keep: the button then goes to the login page here.
 */
export function Relogin() {
  /** Who signed in there when it was another account: turned away, and named in the notice. */
  const [other, setOther] = createSignal('')
  createEffect(() => relogin() || setOther(''))
  let seq = 0
  const onStorage = async (e: StorageEvent) => {
    if (e.key !== 'token' || !relogin()) return
    const id = ++seq
    // Signed out there (the token removed): nobody is signed in to name any more.
    if (!e.newValue) return void setOther('')
    const tok = e.newValue
    const before = accountOf(me())
    // Whose token it is decides, before anything here runs under it. Another account's is never taken over: the editor's
    // path would resolve in that account's base path and a save would overwrite its file. Nor is one the backend refuses.
    const r = await fetchMeAs(tok)
    if (id !== seq || !relogin()) return
    // A refused token replaced the one there: whoever was named is no longer signed in there.
    if (r.code !== 200 || !r.data) return void setOther('')
    if (accountOf(r.data) !== before) return void setOther(r.data.username)
    adoptToken(tok)
    await reboot()
    if (accountOf(me()) === before) return
    // Changed between the look-up and the boot (its base path, say): nothing of what this tab had stays.
    resetAccount()
    const f = pageFolder()
    if (f !== null) void dir.open(f)
  }
  window.addEventListener('storage', onStorage)
  onCleanup(() => window.removeEventListener('storage', onStorage))

  const message = () =>
    !unsavedWork()
      ? t('session.expired')
      : other()
        ? t('session.other_account', { next: other(), cur: me()?.username ?? '' })
        : t('session.expired_unsaved')

  return (
    <Show when={relogin()}>
      <Portal>
        <div class="relogin">
          <div class="toast error" role="alert">
            <Icon name="warning" />
            <span class="toast-msg">{message()}</span>
            <Show
              when={unsavedWork()}
              fallback={
                <button type="button" class="toast-action" onClick={() => signedOut()}>
                  {t('session.sign_in_again')}
                </button>
              }
            >
              <a class="toast-action" href={hrefFor(appConfig.basePath, '/@login')} target="_blank" rel="noopener">
                {t('session.sign_in_new_tab')}
              </a>
            </Show>
          </div>
        </div>
      </Portal>
    </Show>
  )
}

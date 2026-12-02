import { createEffect, createSignal, For, on, Show } from 'solid-js'
import type { Resp } from '~/api/http'
import {
  adminCancel2fa, authnBeginRegister, authnCredentials, authnDelete, authnFinishRegister,
  sshKeyAdd, sshKeyDelete, sshKeyList, twoFaGenerate, twoFaVerify,
  type SshPublicKey, type WebauthnCred,
} from '~/api/me'
import { t } from '~/i18n'
import { copyText } from '~/lib/copytext'
import { formatDate } from '~/lib/format'
import { account, isAdmin, me, Perm, permBit, refreshMe, settingBool } from '~/state/session'
import { Button } from '~/ui/Button'
import { confirmDialog, Dialog } from '~/ui/Dialog'
import { InfoBar, StatusDot } from '~/ui/Feedback'
import { TextInput } from '~/ui/Field'
import { toast } from '~/ui/Toast'
import { tm, type ManageKey } from '../i18n'

function isPasskeyCancel(e: unknown): boolean {
  const name = typeof e === 'object' && e !== null && 'name' in e ? (e as { name: unknown }).name : ''
  return name === 'NotAllowedError' || name === 'AbortError'
}

export function SecurityCards(props: { canRegisterPasskey: () => boolean }) {
  const [otpSetup, setOtpSetup] = createSignal<{ qr: string; secret: string } | null>(null)
  const [otpCode, setOtpCode] = createSignal('')
  const [otpErr, setOtpErr] = createSignal('')
  const [otpBusy, setOtpBusy] = createSignal(false)
  const [creds, setCreds] = createSignal<WebauthnCred[]>([])
  const [credsErr, setCredsErr] = createSignal('')
  const [pkBusy, setPkBusy] = createSignal(false)
  const [sshKeys, setSshKeys] = createSignal<SshPublicKey[]>([])
  const [sshErr, setSshErr] = createSignal('')
  const [sshOpen, setSshOpen] = createSignal(false)
  const [sshTitle, setSshTitle] = createSignal('')
  const [sshKeyText, setSshKeyText] = createSignal('')
  const [sshDlgErr, setSshDlgErr] = createSignal('')
  const [sshBusy, setSshBusy] = createSignal(false)

  const run = async (setBusy: (v: boolean) => void, fn: (who: string) => Promise<void>) => {
    const who = account()
    setBusy(true)
    try { await fn(who) } finally { if (account() === who) setBusy(false) }
  }

  const loadCreds = async (who = account()) => {
    setCredsErr('')
    const r = await authnCredentials()
    if (account() !== who) return
    if (r.code === 200) setCreds(r.data ?? [])
    else setCredsErr(r.message || tm('mg.load_failed'))
  }

  const loadSsh = async (who = account()) => {
    setSshErr('')
    const r = await sshKeyList()
    if (account() !== who) return
    if (r.code === 200) setSshKeys(r.data?.content ?? [])
    else setSshErr(r.message || tm('mg.load_failed'))
  }

  createEffect(on(account, () => { setOtpSetup(null); setOtpCode(''); setOtpErr(''); setSshOpen(false) }, { defer: true }))
  createEffect(() => {
    const who = account()
    if (!me() || !settingBool('webauthn_login_enabled')) return setCreds([])
    void loadCreds(who)
  })
  createEffect(() => {
    const who = account()
    if (!me()) return setSshKeys([])
    void loadSsh(who)
  })

  const confirmRun = async (
    o: { title: ManageKey; msg: ManageKey; params?: Record<string, string>; okText: ManageKey; okMsg: ManageKey },
    fn: () => Promise<Resp<unknown>>,
    after: (who: string) => Promise<unknown>,
    setBusy?: (v: boolean) => void,
  ) => {
    const ok = await confirmDialog({ title: tm(o.title), message: tm(o.msg, o.params), okText: tm(o.okText), danger: true })
    if (!ok) return
    await run(setBusy ?? (() => {}), async (who) => {
      const r = await fn()
      if (account() !== who) return
      if (r.code === 200) {
        await after(who)
        if (account() === who) toast.success(tm(o.okMsg))
      } else toast.error(r.message || tm('mg.load_failed'))
    })
  }

  const start2fa = () => !otpBusy() && run(setOtpBusy, async (who) => {
    setOtpErr('')
    const r = await twoFaGenerate()
    if (account() !== who) return
    if (r.code === 200 && r.data) {
      setOtpSetup(r.data)
      setOtpCode('')
    } else toast.error(r.message || tm('mg.load_failed'))
  })

  const verify2fa = (e: Event) => {
    e.preventDefault()
    const setup = otpSetup()
    const code = otpCode().trim()
    if (!setup || !code || otpBusy()) return
    void run(setOtpBusy, async (who) => {
      setOtpErr('')
      const r = await twoFaVerify(code, setup.secret)
      if (account() !== who) return
      if (r.code === 200) {
        setOtpSetup(null)
        setOtpCode('')
        await refreshMe()
        if (account() === who) toast.success(tm('profile.twofa_enabled_ok'))
      } else setOtpErr(r.message || tm('mg.load_failed'))
    })
  }

  const cancel2fa = () => {
    const cur = me()
    if (!cur || otpBusy()) return
    void confirmRun(
      { title: 'profile.twofa_cancel', msg: 'profile.twofa_cancel_msg', okText: 'profile.twofa_cancel', okMsg: 'profile.twofa_canceled_ok' },
      () => adminCancel2fa(cur.id),
      () => refreshMe(),
      setOtpBusy,
    )
  }

  const addPasskey = () => props.canRegisterPasskey() && !pkBusy() && run(setPkBusy, async (who) => {
    const begin = await authnBeginRegister()
    if (account() !== who) return
    if (begin.code !== 200 || !begin.data) return void toast.error(begin.message || tm('mg.load_failed'))
    let cred: PublicKeyCredential | null
    try {
      const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(begin.data.options.publicKey)
      cred = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null
    } catch (e) {
      if (account() === who && !isPasskeyCancel(e)) toast.error(tm('profile.passkey_failed'))
      return
    }
    if (!cred || account() !== who) return
    const fin = await authnFinishRegister(begin.data.session, JSON.stringify(cred.toJSON()))
    if (account() !== who) return
    if (fin.code === 200) {
      toast.success(tm('profile.passkey_added'))
      await loadCreds(who)
    } else toast.error(fin.message || tm('mg.load_failed'))
  })

  const openSshDialog = () => {
    setSshTitle('')
    setSshKeyText('')
    setSshDlgErr('')
    setSshOpen(true)
  }

  const submitSshKey = () => {
    const title = sshTitle().trim()
    const key = sshKeyText().trim()
    if (!title || !key) return setSshDlgErr(tm('mg.required'))
    if (sshBusy()) return
    void run(setSshBusy, async (who) => {
      setSshDlgErr('')
      const r = await sshKeyAdd(title, key)
      if (account() !== who) return
      if (r.code === 200) {
        setSshOpen(false)
        toast.success(tm('profile.ssh_added'))
        await loadSsh(who)
      } else setSshDlgErr(r.message || tm('mg.load_failed'))
    })
  }

  return (
    <>
      <section class="mg-card">
        <div class="mg-card-head">
          <h2 class="mg-card-title">{tm('profile.twofa')}</h2>
          <Show when={!me()?.otp && !otpSetup()}>
            <Button icon="lock" disabled={otpBusy()} onClick={() => void start2fa()}>{tm('profile.twofa_enable')}</Button>
          </Show>
          <Show when={me()?.otp && isAdmin()}>
            <Button variant="danger" disabled={otpBusy()} onClick={cancel2fa}>{tm('profile.twofa_cancel')}</Button>
          </Show>
        </div>
        <Show
          when={me()?.otp}
          fallback={
            <Show when={otpSetup()} fallback={<span class="mg-st"><StatusDot on={false} />{tm('profile.twofa_off')}</span>}>
              {(setup) => (
                <form class="mg-fields" onSubmit={verify2fa}>
                  <p class="mg-muted">{tm('profile.twofa_scan_hint')}</p>
                  <img class="mg-qr" src={setup().qr} alt={tm('profile.twofa_qr_alt')} width="180" height="180" />
                  <div class="mg-row">
                    <code class="mg-code">{setup().secret}</code>
                    <Button icon="copy" onClick={() => void copyText(setup().secret).then((ok) => ok && toast.success(tm('mg.copied')))}>{tm('mg.copy')}</Button>
                  </div>
                  <label class="mg-field">
                    <span>{tm('profile.twofa_code')}</span>
                    <TextInput value={otpCode()} onInput={(v) => { setOtpCode(v); setOtpErr('') }} inputmode="numeric" autocomplete="one-time-code" placeholder={tm('profile.twofa_code')} />
                  </label>
                  <Show when={otpErr()}><InfoBar role="alert">{otpErr()}</InfoBar></Show>
                  <div class="mg-acts">
                    <Button type="submit" variant="primary" disabled={otpBusy() || !otpCode().trim()}>{tm('profile.twofa_verify')}</Button>
                    <Button onClick={() => setOtpSetup(null)}>{t('common.cancel')}</Button>
                  </div>
                </form>
              )}
            </Show>
          }
        >
          <span class="mg-st"><StatusDot on />{tm('mg.enabled')}</span>
          <Show when={!isAdmin()}><p class="mg-muted">{tm('profile.twofa_contact_admin')}</p></Show>
        </Show>
      </section>

      <Show when={settingBool('webauthn_login_enabled')}>
        <section class="mg-card">
          <div class="mg-card-head">
            <h2 class="mg-card-title">{tm('profile.passkey')}</h2>
            <Button icon="key" disabled={!props.canRegisterPasskey() || pkBusy()} onClick={() => void addPasskey()}>{tm('profile.passkey_add')}</Button>
          </div>
          <Show when={!props.canRegisterPasskey()}><InfoBar>{tm('profile.passkey_unsupported')}</InfoBar></Show>
          <Show when={credsErr()}><InfoBar role="alert">{credsErr()}</InfoBar></Show>
          <Show when={creds().length > 0} fallback={<p class="mg-muted">{tm('profile.passkey_empty')}</p>}>
            <ul class="mg-list">
              <For each={creds()}>
                {(c) => (
                  <li class="mg-item">
                    <div class="mg-item-main"><span class="mg-mono">{c.fingerprint}</span></div>
                    <Button onClick={() => void confirmRun({ title: 'profile.passkey_delete_title', msg: 'profile.passkey_delete_msg', params: { fp: c.fingerprint }, okText: 'mg.delete', okMsg: 'profile.passkey_deleted' }, () => authnDelete(c.id), loadCreds)}>
                      {tm('mg.delete')}
                    </Button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </section>
      </Show>

      <section class="mg-card">
        <div class="mg-card-head">
          <h2 class="mg-card-title">{tm('profile.ssh')}</h2>
          <Button icon="plus" onClick={openSshDialog}>{tm('profile.ssh_add')}</Button>
        </div>
        <Show when={!permBit(Perm.FtpRead)}><p class="mg-muted">{tm('profile.ssh_sftp_hint')}</p></Show>
        <Show when={sshErr()}><InfoBar role="alert">{sshErr()}</InfoBar></Show>
        <Show when={sshKeys().length > 0} fallback={<p class="mg-muted">{tm('profile.ssh_empty')}</p>}>
          <ul class="mg-list">
            <For each={sshKeys()}>
              {(k) => (
                <li class="mg-item">
                  <div class="mg-item-main">
                    <span class="mg-item-name">{k.title}</span>
                    <span class="mg-mono">{k.fingerprint}</span>
                    <span class="mg-muted">
                      {tm('profile.ssh_added_at', { time: formatDate(k.added_time) })} · {tm('profile.ssh_last_used', { time: formatDate(k.last_used_time) || tm('profile.ssh_never_used') })}
                    </span>
                  </div>
                  <Button onClick={() => void confirmRun({ title: 'profile.ssh_delete_title', msg: 'profile.ssh_delete_msg', params: { title: k.title }, okText: 'mg.delete', okMsg: 'profile.ssh_deleted' }, () => sshKeyDelete(k.id), loadSsh)}>
                    {tm('mg.delete')}
                  </Button>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </section>

      <Dialog open={sshOpen()} title={tm('profile.ssh_add')} okText={tm('mg.add')} okDisabled={sshBusy()} onClose={() => setSshOpen(false)} onConfirm={submitSshKey}>
        <div class="mg-fields">
          <label class="dlg-label">
            <span>{tm('profile.ssh_title')}</span>
            <TextInput value={sshTitle()} onInput={(v) => { setSshTitle(v); setSshDlgErr('') }} />
          </label>
          <label class="dlg-label">
            <span>{tm('profile.ssh_key')}</span>
            <textarea class="mg-textarea" value={sshKeyText()} placeholder={tm('profile.ssh_key_ph')} onInput={(e) => { setSshKeyText(e.currentTarget.value); setSshDlgErr('') }} />
          </label>
          <Show when={sshDlgErr()}><div class="dlg-error" role="alert">{sshDlgErr()}</div></Show>
        </div>
      </Dialog>
    </>
  )
}

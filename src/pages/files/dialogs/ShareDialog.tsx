import { createMemo, createSignal, createUniqueId, For, Show } from 'solid-js'
import { shareCreate, type Share } from '~/api/share'
import type { Obj, User } from '~/api/types'
import { appConfig } from '~/config'
import { t } from '~/i18n'
import { copyText } from '~/lib/copytext'
import { formatDate } from '~/lib/format'
import { expiresAt, randomCode, shareFiles, shareLink, shareText, toDateTimeLocal, validShareId, type Expiry } from '~/lib/share'
import { isAdmin, me, Perm, permBit } from '~/state/session'
import { Button } from '~/ui/Button'
import { Dialog, openModal } from '~/ui/Dialog'
import { InfoBar } from '~/ui/Feedback'
import { Radio, Select, TextInput } from '~/ui/Field'
import { Icon } from '~/ui/Icon'
import { toast } from '~/ui/Toast'

const SHOWN = 5

const EXPIRIES = [
  ['never', 'share.never'],
  ['1d', 'share.d1'],
  ['7d', 'share.d7'],
  ['30d', 'share.d30'],
  ['custom', 'share.custom'],
] as const satisfies readonly (readonly [Expiry, 'share.never' | 'share.d1' | 'share.d7' | 'share.d30' | 'share.custom'])[]

/** Modal dialog to create a share for the selected items, then show the link and access code (spec §8.8). */
export function shareDialog(o: { dir: string; objs: readonly Obj[] }): Promise<Share | null> {
  return openModal<Share | null>((done) => {
    let closed = false
    const [expiry, setExpiry] = createSignal<Expiry>('never')
    const [customDate, setCustomDate] = createSignal('')
    const [pwd, setPwd] = createSignal('')
    const [maxStr, setMaxStr] = createSignal('0')
    const [remark, setRemark] = createSignal('')
    const [creator, setCreator] = createSignal('')
    const [users, setUsers] = createSignal<User[]>([])
    const [customId, setCustomId] = createSignal('')
    const [busy, setBusy] = createSignal(false)
    const [error, setError] = createSignal('')
    const [created, setCreated] = createSignal<Share | null>(null)

    const [expiryGroup, pwdId, maxId, remarkId, creatorId, customIdInput, linkId] = [
      createUniqueId(),
      createUniqueId(),
      createUniqueId(),
      createUniqueId(),
      createUniqueId(),
      createUniqueId(),
      createUniqueId(),
    ]

    if (isAdmin()) {
      void import('~/api/user')
        .then((m) => m.userList())
        .then((r) => {
          if (!closed && r.code === 200 && r.data) setUsers(r.data.content ?? [])
        })
        .catch(() => {})
    }

    const close = () => {
      if (closed) return
      closed = true
      done(created())
    }
    const edit = <T,>(set: (v: T) => void) => (v: T) => {
      set(v)
      setError('')
    }

    const creatorOptions = createMemo(() => [
      { value: '', label: t('share.creator_self') },
      ...users()
        .filter((u) => u.role !== 1 && u.username !== me()?.username)
        .map((u) => ({
          value: u.username,
          label: ((u.permission >> Perm.Share) & 1) === 1 ? u.username : `${u.username} (${t('share.creator_no_perm')})`,
        })),
    ])

    const canCustomId = () => permBit(Perm.CustomShareId) || (isAdmin() && creator() !== '')
    const badId = createMemo(() => canCustomId() && customId() !== '' && !validShareId(customId()))
    const customPast = createMemo(() => {
      if (expiry() !== 'custom' || !customDate()) return false
      const ts = new Date(customDate()).getTime()
      return Number.isNaN(ts) || ts <= Date.now()
    })
    const customMissing = () => expiry() === 'custom' && !customDate()
    const canSubmit = createMemo(() => !busy() && !badId() && !customPast() && !customMissing() && o.objs.length > 0)
    const link = createMemo(() => {
      const s = created()
      return s ? shareLink(location.origin, appConfig.basePath, s.id) : ''
    })

    const submit = async () => {
      if (!canSubmit() || created()) return
      setBusy(true)
      setError('')
      const n = Number(maxStr())
      const max_accessed = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
      const id = canCustomId() && customId() ? customId() : undefined
      const cr = isAdmin() && creator() ? creator() : undefined
      const r = await shareCreate({
        files: shareFiles(me()?.base_path ?? '/', o.dir, o.objs.map((x) => x.name)),
        expires: expiresAt(expiry(), new Date(), customDate()),
        pwd: pwd(),
        max_accessed,
        remark: remark(),
        ...(id ? { id } : {}),
        ...(cr ? { creator: cr } : {}),
      })
      if (closed) return
      setBusy(false)
      if (r.code !== 200 || !r.data) {
        setError(r.message || t('ops.failed'))
        return
      }
      setCreated(r.data)
    }

    const copy = async () => {
      const s = created()
      if (!s) return
      const text = shareText(link(), s.pwd, (k, p) => t(k, p))
      if (await copyText(text)) toast.success(t('ops.link_copied'))
      else toast.error(t('ops.copy_failed'))
    }

    return (
      <Dialog
        open
        width={480}
        title={t('share.title')}
        onClose={close}
        onConfirm={created() ? undefined : () => void submit()}
        okDisabled={!canSubmit()}
        footer={
          created() ? (
            <>
              <Button onClick={close}>{t('share.finish')}</Button>
              <Button variant="primary" onClick={() => void copy()}>{t('share.copy')}</Button>
            </>
          ) : undefined
        }
      >
        <Show
          when={created()}
          fallback={
            <>
              <Show when={error()}>
                <div class="shr-alert"><InfoBar role="alert">{error()}</InfoBar></div>
              </Show>

              <div class="dlg-label">
                <span>{t('share.files')}</span>
                <ul class="shr-files">
                  <For each={o.objs.slice(0, SHOWN)}>{(item) => <li title={item.name}>{item.name}</li>}</For>
                  <Show when={o.objs.length > SHOWN}>
                    <li class="more">{t('share.more_files', { n: o.objs.length })}</li>
                  </Show>
                </ul>
              </div>

              <Show when={isAdmin()}>
                <div class="dlg-label">
                  <label for={creatorId}>{t('share.creator')}</label>
                  <Select id={creatorId} value={creator()} options={creatorOptions()} disabled={busy()} onChange={edit(setCreator)} />
                </div>
              </Show>

              <div class="dlg-label">
                <span>{t('share.expiry')}</span>
                <div class="shr-radios" role="radiogroup" aria-label={t('share.expiry')}>
                  <For each={EXPIRIES}>
                    {([value, labelKey]) => (
                      <Radio name={expiryGroup} label={t(labelKey)} checked={expiry() === value} disabled={busy()} onChange={() => edit(setExpiry)(value)} />
                    )}
                  </For>
                </div>
                <Show when={expiry() === 'custom'}>
                  <input
                    type="datetime-local"
                    class="input shr-date"
                    aria-label={t('share.custom')}
                    min={toDateTimeLocal(new Date())}
                    value={customDate()}
                    disabled={busy()}
                    aria-invalid={customPast() ? 'true' : undefined}
                    onInput={(e) => edit(setCustomDate)(e.currentTarget.value)}
                  />
                  <Show when={customPast()}><div class="dlg-error" role="alert">{t('share.past')}</div></Show>
                </Show>
              </div>

              <div class="dlg-label">
                <label for={pwdId}>{t('share.pwd')}</label>
                <div class="shr-inline">
                  <TextInput id={pwdId} value={pwd()} disabled={busy()} autocomplete="off" onInput={edit(setPwd)} />
                  <Button disabled={busy()} onClick={() => edit(setPwd)(randomCode())}>{t('share.random')}</Button>
                </div>
              </div>

              <div class="dlg-label">
                <label for={maxId}>{t('share.max')}</label>
                <TextInput id={maxId} type="number" min="0" step="1" class="shr-num" value={maxStr()} disabled={busy()} onInput={edit(setMaxStr)} />
                <div class="shr-hint">{t('share.max_hint')}</div>
              </div>

              <div class="dlg-label">
                <label for={remarkId}>{t('share.remark')}</label>
                <TextInput id={remarkId} value={remark()} disabled={busy()} onInput={edit(setRemark)} />
              </div>

              <Show when={canCustomId()}>
                <div class="dlg-label">
                  <label for={customIdInput}>{t('share.custom_id')}</label>
                  <TextInput
                    id={customIdInput}
                    value={customId()}
                    disabled={busy()}
                    placeholder={t('share.custom_id_hint')}
                    autocomplete="off"
                    aria-invalid={badId() ? 'true' : undefined}
                    onInput={edit(setCustomId)}
                  />
                  <Show when={badId()}><div class="dlg-error" role="alert">{t('share.bad_id')}</div></Show>
                </div>
              </Show>
            </>
          }
        >
          {(s) => {
            const expText = () => (s().expires ? formatDate(s().expires!) : '')
            return (
              <div class="shr-result">
                <div class="shr-done"><Icon name="check" /><span>{t('share.done')}</span></div>
                <div class="dlg-label">
                  <label for={linkId}>{t('share.link')}</label>
                  <TextInput
                    id={linkId}
                    mono
                    readonly
                    autofocus
                    value={link()}
                    onInput={() => {}}
                    onFocus={(e) => e.currentTarget.select()}
                    onClick={(e) => e.currentTarget.select()}
                  />
                </div>
                <Show when={s().pwd || expText()}>
                  <div class="shr-meta">
                    <Show when={s().pwd}><span class="shr-code"><span>{t('share.pwd')}</span><code>{s().pwd}</code></span></Show>
                    <Show when={expText()}><span class="shr-exp">{t('share.expires_at', { time: expText() })}</span></Show>
                  </div>
                </Show>
              </div>
            )
          }}
        </Show>
      </Dialog>
    )
  })
}

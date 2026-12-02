import { createMemo, createSignal, createUniqueId, Index, Show } from 'solid-js'
import { shareCreate, shareUpdate, type Share, type ShareUpdate } from '~/api/share'
import type { User } from '~/api/types'
import { userList } from '~/api/user'
import { t } from '~/i18n'
import { randomCode, toDateTimeLocal, validShareId } from '~/lib/share'
import { isAdmin, me, Perm, permBit } from '~/state/session'
import { Button, IconButton } from '~/ui/Button'
import { Dialog, openModal } from '~/ui/Dialog'
import { InfoBar } from '~/ui/Feedback'
import { Select, Switch, TextInput } from '~/ui/Field'
import { toast } from '~/ui/Toast'
import { tm, type ManageKey } from '../i18n'
import { pickServerFolder } from '../path'

const ORDER_BY = [['', 'shares.opt_default'], ['name', 'shares.opt_name'], ['size', 'shares.opt_size'], ['modified', 'shares.opt_modified']] as const
const ORDER_DIR = [['', 'shares.opt_default'], ['asc', 'shares.opt_asc'], ['desc', 'shares.opt_desc']] as const
const EXTRACT = [['', 'shares.opt_default'], ['front', 'shares.opt_front'], ['back', 'shares.opt_back']] as const
const toOpts = (xs: readonly (readonly [string, ManageKey])[]) => xs.map(([value, k]) => ({ value, label: tm(k) }))

function parseInitialExpiry(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  return !Number.isNaN(d.getTime()) && d.getFullYear() > 1 ? toDateTimeLocal(d) : ''
}

function userLabel(u: User): string {
  return ((u.permission >> Perm.Share) & 1) === 1 ? u.username : `${u.username} (${t('share.creator_no_perm')})`
}

/** Modal dialog for creating or editing a share in `/@manage/shares` (spec §11.2, Task 30). */
export function shareEditDialog(o: { share?: Share }): Promise<boolean> {
  return openModal<boolean>((done) => {
    let closed = false
    const base = o.share
    const isEdit = !!base
    const initialExp = parseInitialExpiry(base?.expires)

    const [files, setFiles] = createSignal<string[]>(base?.files?.length ? [...base.files] : [''])
    const [expires, setExpires] = createSignal(initialExp)
    const [pwd, setPwd] = createSignal(base?.pwd ?? '')
    const [maxStr, setMaxStr] = createSignal(String(base?.max_accessed ?? 0))
    const [disabled, setDisabled] = createSignal(base?.disabled ?? false)
    const [remark, setRemark] = createSignal(base?.remark ?? '')
    const [readme, setReadme] = createSignal(base?.readme ?? '')
    const [header, setHeader] = createSignal(base?.header ?? '')
    const [orderBy, setOrderBy] = createSignal(base?.order_by ?? '')
    const [orderDir, setOrderDir] = createSignal(base?.order_direction ?? '')
    const [extractFolder, setExtractFolder] = createSignal(base?.extract_folder ?? '')
    const [creator, setCreator] = createSignal(base?.creator ?? '')
    const [users, setUsers] = createSignal<User[]>([])
    const [idVal, setIdVal] = createSignal('')
    const [busy, setBusy] = createSignal(false)
    const [error, setError] = createSignal('')

    const uid = createUniqueId()
    const fid = (k: string) => `${uid}-${k}`

    if (isAdmin()) {
      void userList()
        .then((r) => {
          if (!closed && r.code === 200 && r.data) setUsers(r.data.content ?? [])
        })
        .catch(() => {})
    }

    const close = (changed: boolean) => {
      if (closed) return
      closed = true
      done(changed)
    }

    const creatorOptions = createMemo(() => {
      const nonGuest = users().filter((u) => u.role !== 1)
      if (!isEdit) {
        return [
          { value: '', label: t('share.creator_self') },
          ...nonGuest.filter((u) => u.username !== me()?.username).map((u) => ({ value: u.username, label: userLabel(u) })),
        ]
      }
      const mapped = nonGuest.map((u) => ({ value: u.username, label: userLabel(u) }))
      if (base.creator && !mapped.some((x) => x.value === base.creator)) mapped.unshift({ value: base.creator, label: base.creator })
      return mapped
    })

    // v4.2.10 sharing.go:1426 checks bit 15 strictly on update; create allows admin-on-behalf without bit 15.
    const canCustomId = () => (isEdit ? permBit(Perm.CustomShareId) : permBit(Perm.CustomShareId) || (isAdmin() && creator() !== ''))
    const badId = createMemo(() => canCustomId() && idVal() !== '' && !validShareId(idVal()))
    const cleanFiles = createMemo(() => files().map((s) => s.trim()).filter(Boolean))
    const canSubmit = createMemo(() => !busy() && !badId() && cleanFiles().length > 0)

    const setFileAt = (i: number, v: string) => {
      setFiles((prev) => prev.map((x, idx) => (idx === i ? v : x)))
      setError('')
    }
    const removeFileAt = (i: number) => {
      setFiles((prev) => prev.filter((_, idx) => idx !== i))
      setError('')
    }
    const pickDir = async () => {
      const picked = await pickServerFolder({ title: tm('shares.pick_folder'), initial: '/', base: me()?.base_path ?? '/' })
      if (closed || !picked) return
      setFiles((prev) => (prev.length === 1 && prev[0]!.trim() === '' ? [picked] : [...prev, picked]))
      setError('')
    }

    const resolvedExpires = (): string | null => {
      const raw = expires().trim()
      if (!raw) return null
      if (base && raw === initialExp) return base.expires
      const d = new Date(raw)
      return Number.isNaN(d.getTime()) ? null : d.toISOString()
    }

    const submit = async () => {
      if (!canSubmit()) return
      setBusy(true)
      setError('')
      const n = Number(maxStr())
      const max_accessed = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
      const r = base
        ? await shareUpdate({
            id: base.id,
            files: cleanFiles(),
            expires: resolvedExpires(),
            pwd: pwd(),
            accessed: base.accessed,
            max_accessed,
            disabled: disabled(),
            remark: remark(),
            readme: readme(),
            header: header(),
            order_by: orderBy(),
            order_direction: orderDir(),
            extract_folder: extractFolder(),
            creator: isAdmin() ? creator() : base.creator,
            ...(canCustomId() && idVal() && idVal() !== base.id ? { new_id: idVal() } : {}),
          } satisfies ShareUpdate)
        : await shareCreate({
            files: cleanFiles(),
            expires: resolvedExpires(),
            pwd: pwd(),
            max_accessed,
            remark: remark(),
            ...(canCustomId() && idVal() ? { id: idVal() } : {}),
            ...(isAdmin() && creator() ? { creator: creator() } : {}),
            ...(disabled() ? { disabled: true } : {}),
            ...(readme() ? { readme: readme() } : {}),
            ...(header() ? { header: header() } : {}),
            ...(orderBy() ? { order_by: orderBy() } : {}),
            ...(orderDir() ? { order_direction: orderDir() } : {}),
            ...(extractFolder() ? { extract_folder: extractFolder() } : {}),
          })
      if (closed) return
      setBusy(false)
      if (r.code !== 200) {
        setError(r.message || t('ops.failed'))
        return
      }
      toast.success(tm('mg.saved'))
      close(true)
    }

    return (
      <Dialog open width={520} title={isEdit ? tm('shares.edit_title') : tm('shares.new')} onClose={() => close(false)} onConfirm={() => void submit()} okDisabled={!canSubmit()}>
        <Show when={error()}>
          <div class="shr-alert"><InfoBar role="alert">{error()}</InfoBar></div>
        </Show>

        <div class="dlg-label">
          <span>{t('share.files')}</span>
          <div class="mg-files">
            <Index each={files()}>
              {(file, i) => (
                <div class="mg-file-row">
                  <TextInput value={file()} placeholder="/..." disabled={busy()} aria-label={tm('shares.file_path')} onInput={(v) => setFileAt(i, v)} />
                  <IconButton icon="delete" label={tm('shares.remove_file')} disabled={busy()} onClick={() => removeFileAt(i)} />
                </div>
              )}
            </Index>
            <div class="shr-inline">
              <Button icon="plus" disabled={busy()} onClick={() => setFiles((p) => [...p, ''])}>{tm('shares.add_file')}</Button>
              <Button icon="folder" disabled={busy()} onClick={() => void pickDir()}>{tm('shares.pick_folder')}</Button>
            </div>
          </div>
        </div>

        <Show when={isAdmin()}>
          <div class="dlg-label">
            <label for={fid('cr')}>{t('share.creator')}</label>
            <Select id={fid('cr')} value={creator()} options={creatorOptions()} disabled={busy()} onChange={setCreator} />
          </div>
        </Show>

        <Show when={canCustomId()}>
          <div class="dlg-label">
            <label for={fid('id')}>{isEdit ? tm('shares.new_id') : t('share.custom_id')}</label>
            <TextInput
              id={fid('id')}
              value={idVal()}
              disabled={busy()}
              placeholder={isEdit ? base!.id : t('share.custom_id_hint')}
              autocomplete="off"
              aria-invalid={badId() ? 'true' : undefined}
              onInput={(v) => { setIdVal(v); setError('') }}
            />
            <Show when={isEdit}><div class="shr-hint">{tm('shares.new_id_hint')}</div></Show>
            <Show when={badId()}><div class="dlg-error" role="alert">{t('share.bad_id')}</div></Show>
          </div>
        </Show>

        <div class="dlg-row">
          <div class="dlg-label">
            <label for={fid('exp')}>{t('share.expiry')}</label>
            <div class="shr-inline">
              <input id={fid('exp')} type="datetime-local" class="input" value={expires()} disabled={busy()} onInput={(e) => setExpires(e.currentTarget.value)} />
              <Show when={expires()}><Button disabled={busy()} onClick={() => setExpires('')}>{tm('shares.clear_expiry')}</Button></Show>
            </div>
          </div>
          <div class="dlg-label">
            <label for={fid('max')}>{t('share.max')}</label>
            <TextInput id={fid('max')} type="number" min="0" step="1" class="shr-num" value={maxStr()} disabled={busy()} onInput={setMaxStr} />
          </div>
        </div>

        <div class="dlg-row">
          <div class="dlg-label">
            <label for={fid('pwd')}>{t('share.pwd')}</label>
            <div class="shr-inline">
              <TextInput id={fid('pwd')} value={pwd()} disabled={busy()} autocomplete="off" onInput={setPwd} />
              <Button disabled={busy()} onClick={() => setPwd(randomCode())}>{t('share.random')}</Button>
            </div>
          </div>
          <div class="dlg-label">
            <label for={fid('rmk')}>{t('share.remark')}</label>
            <TextInput id={fid('rmk')} value={remark()} disabled={busy()} onInput={setRemark} />
          </div>
        </div>

        <Switch checked={disabled()} disabled={busy()} label={tm('shares.disabled')} onChange={setDisabled} />

        <div class="dlg-row">
          <div class="dlg-label">
            <label for={fid('ob')}>{tm('shares.order_by')}</label>
            <Select id={fid('ob')} value={orderBy()} options={toOpts(ORDER_BY)} disabled={busy()} onChange={setOrderBy} />
          </div>
          <div class="dlg-label">
            <label for={fid('od')}>{tm('shares.order_dir')}</label>
            <Select id={fid('od')} value={orderDir()} options={toOpts(ORDER_DIR)} disabled={busy()} onChange={setOrderDir} />
          </div>
          <div class="dlg-label">
            <label for={fid('ef')}>{tm('shares.extract_folder')}</label>
            <Select id={fid('ef')} value={extractFolder()} options={toOpts(EXTRACT)} disabled={busy()} onChange={setExtractFolder} />
          </div>
        </div>

        <div class="dlg-label">
          <label for={fid('hd')}>{tm('shares.header')}</label>
          <textarea id={fid('hd')} class="mg-textarea" rows="2" value={header()} disabled={busy()} onInput={(e) => setHeader(e.currentTarget.value)} />
        </div>

        <div class="dlg-label">
          <label for={fid('rm')}>{tm('shares.readme')}</label>
          <textarea id={fid('rm')} class="mg-textarea" rows="3" value={readme()} disabled={busy()} onInput={(e) => setReadme(e.currentTarget.value)} />
        </div>
      </Dialog>
    )
  })
}

import { createMemo, createSignal, createUniqueId, For, Show } from 'solid-js'
import { metaCreate, metaUpdate, type Meta } from '~/api/meta'
import type { User } from '~/api/types'
import { dir } from '~/state/files'
import { account, me } from '~/state/session'
import { Button } from '~/ui/Button'
import { Dialog, openModal } from '~/ui/Dialog'
import { InfoBar } from '~/ui/Feedback'
import { Checkbox, Switch, TextInput } from '~/ui/Field'
import { toast } from '~/ui/Toast'
import { tm } from '../i18n'
import { pickServerFolder } from '../path'

interface UserOpt {
  id: number
  label: string
}

function buildUserOptions(users: readonly User[], initial: readonly number[]): UserOpt[] {
  const known = new Set(users.map((u) => u.id))
  const extras = initial.filter((id) => !known.has(id)).map((id) => ({ id, label: `#${id}` }))
  return [...users.map((u) => ({ id: u.id, label: u.username })), ...extras]
}

function toggleId(list: readonly number[], id: number, on: boolean): number[] {
  return on ? (list.includes(id) ? [...list] : [...list, id]) : list.filter((x) => x !== id)
}

function UserChecklist(props: {
  label: string
  options: readonly UserOpt[]
  selected: readonly number[]
  sub: boolean
  disabled: boolean
  onToggle: (id: number, on: boolean) => void
  onSub: (on: boolean) => void
}) {
  return (
    <fieldset class="mg-m-sec">
      <legend class="mg-m-lbl">{props.label}</legend>
      <div class="mg-m-users">
        <Show when={props.options.length > 0} fallback={<span class="mg-m-hint">{tm('metas.no_users')}</span>}>
          <For each={props.options}>
            {(u) => (
              <Checkbox
                checked={props.selected.includes(u.id)}
                disabled={props.disabled}
                label={u.label}
                onChange={(on) => props.onToggle(u.id, on)}
              />
            )}
          </For>
        </Show>
      </div>
      <div class="mg-m-foot">
        <span class="mg-m-hint">{tm('metas.users_hint')}</span>
        <Checkbox checked={props.sub} disabled={props.disabled} label={tm('metas.apply_sub')} onChange={props.onSub} />
      </div>
    </fieldset>
  )
}

/** Modal dialog for creating or editing a path Meta entry (spec §13.4, Task 34). */
export function metaDialog(o: { meta?: Meta; users: () => readonly User[] }): Promise<boolean> {
  return openModal<boolean>((done) => {
    let closed = false
    const base = o.meta
    const isEdit = !!base

    const [path, setPath] = createSignal(base?.path ?? '')
    const [password, setPassword] = createSignal(base?.password ?? '')
    const [pSub, setPSub] = createSignal(base?.p_sub ?? false)
    const [write, setWrite] = createSignal(base?.write ?? false)
    const [wSub, setWSub] = createSignal(base?.w_sub ?? false)
    const [hide, setHide] = createSignal(base?.hide ?? '')
    const [hSub, setHSub] = createSignal(base?.h_sub ?? false)
    const [header, setHeader] = createSignal(base?.header ?? '')
    const [headerSub, setHeaderSub] = createSignal(base?.header_sub ?? false)
    const [readme, setReadme] = createSignal(base?.readme ?? '')
    const [rSub, setRSub] = createSignal(base?.r_sub ?? false)
    const [readUsers, setReadUsers] = createSignal<number[]>(base ? [...base.read_users] : [])
    const [readUsersSub, setReadUsersSub] = createSignal(base?.read_users_sub ?? false)
    const [writeUsers, setWriteUsers] = createSignal<number[]>(base ? [...base.write_users] : [])
    const [writeUsersSub, setWriteUsersSub] = createSignal(base?.write_users_sub ?? false)
    const [busy, setBusy] = createSignal(false)
    const [error, setError] = createSignal('')

    const readOpts = createMemo(() => buildUserOptions(o.users(), base?.read_users ?? []))
    const writeOpts = createMemo(() => buildUserOptions(o.users(), base?.write_users ?? []))

    const uid = createUniqueId()
    const fid = (k: string) => `${uid}-${k}`

    const close = (changed: boolean) => {
      if (closed) return
      closed = true
      done(changed)
    }

    const trimmedPath = () => path().trim()
    const badPath = () => trimmedPath() !== '' && !trimmedPath().startsWith('/')
    const canSubmit = () => !busy() && trimmedPath().startsWith('/')

    const pickPath = async () => {
      const who = account()
      const picked = await pickServerFolder({
        title: tm('metas.pick_path'),
        initial: trimmedPath() || '/',
        base: me()?.base_path ?? '/',
      })
      if (closed || account() !== who || !picked) return
      setPath(picked)
      setError('')
    }

    const submit = async () => {
      if (!canSubmit()) return
      const who = account()
      setBusy(true)
      setError('')
      const payload: Meta = {
        id: base?.id ?? 0,
        path: trimmedPath(),
        read_users: readUsers(),
        read_users_sub: readUsersSub(),
        write_users: writeUsers(),
        write_users_sub: writeUsersSub(),
        password: password(),
        p_sub: pSub(),
        write: write(),
        w_sub: wSub(),
        hide: hide(),
        h_sub: hSub(),
        readme: readme(),
        r_sub: rSub(),
        header: header(),
        header_sub: headerSub(),
      }
      const r = base ? await metaUpdate(payload) : await metaCreate(payload)
      if (closed || account() !== who) return
      setBusy(false)
      if (r.code !== 200) {
        setError(r.message || tm('mg.load_failed'))
        return
      }
      dir.invalidateTree('/')
      toast.success(tm('mg.saved'))
      close(true)
    }

    return (
      <Dialog
        open
        width={600}
        title={isEdit ? tm('metas.edit_title') : tm('metas.new')}
        okText={tm('mg.save')}
        okDisabled={!canSubmit()}
        onClose={() => close(false)}
        onConfirm={() => void submit()}
      >
        <div class="mg-m-form">
          <Show when={error()}>
            <InfoBar role="alert">{error()}</InfoBar>
          </Show>

          <div class="dlg-label">
            <label for={fid('path')}>{tm('metas.path')}</label>
            <div class="mg-m-row">
              <TextInput
                id={fid('path')}
                mono
                value={path()}
                placeholder="/..."
                disabled={busy()}
                aria-invalid={badPath() ? 'true' : undefined}
                onInput={(v) => {
                  setPath(v)
                  setError('')
                }}
              />
              <Button icon="folder" disabled={busy()} onClick={() => void pickPath()}>
                {tm('mg.choose')}
              </Button>
            </div>
            <Show when={badPath()}>
              <div class="dlg-error" role="alert">{tm('metas.path_slash')}</div>
            </Show>
          </div>

          <fieldset class="mg-m-sec">
            <legend class="mg-m-lbl"><label for={fid('pwd')}>{tm('metas.password')}</label></legend>
            <div class="mg-m-row">
              <TextInput id={fid('pwd')} value={password()} disabled={busy()} autocomplete="off" onInput={setPassword} />
              <Checkbox checked={pSub()} disabled={busy()} label={tm('metas.apply_sub')} onChange={setPSub} />
            </div>
          </fieldset>

          <fieldset class="mg-m-sec">
            <legend class="mg-m-lbl">{tm('metas.write')}</legend>
            <div class="mg-m-foot">
              <Switch checked={write()} disabled={busy()} label={tm('metas.allow_write')} onChange={setWrite} />
              <Checkbox checked={wSub()} disabled={busy()} label={tm('metas.apply_sub')} onChange={setWSub} />
            </div>
          </fieldset>

          <fieldset class="mg-m-sec">
            <legend class="mg-m-lbl"><label for={fid('hide')}>{tm('metas.hide')}</label></legend>
            <textarea
              id={fid('hide')}
              class="mg-textarea mg-m-ta"
              rows="2"
              value={hide()}
              disabled={busy()}
              onInput={(e) => {
                setHide(e.currentTarget.value)
                setError('')
              }}
            />
            <div class="mg-m-foot">
              <span class="mg-m-hint">{tm('metas.hide_hint')}</span>
              <Checkbox checked={hSub()} disabled={busy()} label={tm('metas.apply_sub')} onChange={setHSub} />
            </div>
          </fieldset>

          <fieldset class="mg-m-sec">
            <legend class="mg-m-lbl"><label for={fid('header')}>{tm('metas.header')}</label></legend>
            <textarea
              id={fid('header')}
              class="mg-textarea mg-m-ta"
              rows="2"
              value={header()}
              disabled={busy()}
              onInput={(e) => setHeader(e.currentTarget.value)}
            />
            <div class="mg-m-foot">
              <span />
              <Checkbox checked={headerSub()} disabled={busy()} label={tm('metas.apply_sub')} onChange={setHeaderSub} />
            </div>
          </fieldset>

          <fieldset class="mg-m-sec">
            <legend class="mg-m-lbl"><label for={fid('readme')}>{tm('metas.readme')}</label></legend>
            <textarea
              id={fid('readme')}
              class="mg-textarea mg-m-ta"
              rows="3"
              value={readme()}
              disabled={busy()}
              onInput={(e) => setReadme(e.currentTarget.value)}
            />
            <div class="mg-m-foot">
              <span />
              <Checkbox checked={rSub()} disabled={busy()} label={tm('metas.apply_sub')} onChange={setRSub} />
            </div>
          </fieldset>

          <UserChecklist
            label={tm('metas.read_users')}
            options={readOpts()}
            selected={readUsers()}
            sub={readUsersSub()}
            disabled={busy()}
            onToggle={(id, on) => setReadUsers((prev) => toggleId(prev, id, on))}
            onSub={setReadUsersSub}
          />

          <UserChecklist
            label={tm('metas.write_users')}
            options={writeOpts()}
            selected={writeUsers()}
            sub={writeUsersSub()}
            disabled={busy()}
            onToggle={(id, on) => setWriteUsers((prev) => toggleId(prev, id, on))}
            onSub={setWriteUsersSub}
          />
        </div>
      </Dialog>
    )
  })
}

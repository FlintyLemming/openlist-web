import { createEffect, createSignal, createUniqueId, For, Show } from 'solid-js'
import { createStore } from 'solid-js/store'
import { setTool } from '~/api/admin'
import { t, type DictKey } from '~/i18n'
import { joinPath } from '~/lib/path'
import { belowBase } from '~/lib/task-name'
import { me } from '~/state/session'
import { Button } from '~/ui/Button'
import { Spinner, StatusDot } from '~/ui/Feedback'
import { Checkbox, TextInput } from '~/ui/Field'
import { pickFolder } from '~/ui/FolderPicker'
import { toast } from '~/ui/Toast'
import { bodyFor, toolLabel, type ToolDef, type ToolField, type ToolStatus } from './tools'

const STATUS_KEY: Record<ToolStatus, DictKey> = {
  ready: 'dl.ready',
  not_ready: 'dl.not_ready',
  unset: 'dl.unset',
}

export interface ToolCardProps {
  def: ToolDef
  status: ToolStatus
  values: Record<string, string>
  onSaved: () => Promise<void> | void
  ref?: (el: HTMLElement) => void
}

export function ToolCard(props: ToolCardProps) {
  const uid = createUniqueId()
  const base = () => me()?.base_path ?? '/'
  const [form, setForm] = createStore<Record<string, string>>({})
  const [external, setExternal] = createStore<Record<string, string | null>>({})
  const [showSecret, setShowSecret] = createSignal(false)
  const [saving, setSaving] = createSignal(false)

  const synced = new Map<string, { base: string; raw: string }>()
  createEffect(() => {
    const vals = props.values
    const b = base()
    for (const f of props.def.fields) {
      const raw = vals[f.setting] ?? ''
      const prev = synced.get(f.key)
      if (prev && prev.base === b && prev.raw === raw) continue
      synced.set(f.key, { base: b, raw })
      if (f.kind === 'folder' && raw) {
        const rel = belowBase(raw, b)
        setForm(f.key, rel ?? raw)
        setExternal(f.key, rel === null ? raw : null)
      } else {
        setForm(f.key, raw)
        setExternal(f.key, null)
      }
    }
  })

  const setVal = (key: string, val: string) => {
    setForm(key, val)
    setExternal(key, null)
  }

  const browse = async (f: ToolField) => {
    const picked = await pickFolder({ title: t(f.label), initial: form[f.key] || '/' })
    if (picked !== null) setVal(f.key, picked)
  }

  const save = async () => {
    if (saving()) return
    setSaving(true)
    const b = base()
    const rawForm: Record<string, string> = {}
    for (const f of props.def.fields) {
      const v = form[f.key] ?? ''
      if (f.kind === 'folder') {
        rawForm[f.key] = external[f.key] ?? (v.trim() ? joinPath(b, v.trim()) : '')
      } else {
        rawForm[f.key] = v
      }
    }
    const r = await setTool(props.def.endpoint, bodyFor(props.def, rawForm))
    setSaving(false)
    if (r.code === 200) toast.success(r.data || r.message)
    else if (r.code === 400) toast.error(t('dl.not_saved', { msg: r.message || t('ops.failed') }))
    else toast.error(t('dl.saved_test_failed', { msg: r.message || t('ops.failed') }))
    await props.onSaved()
  }

  return (
    <article ref={props.ref} class="dl-card" data-tool={props.def.name}>
      <header class="dl-card-head">
        <h3 class="dl-name">{toolLabel(props.def.name)}</h3>
        <span class="dl-st" classList={{ ready: props.status === 'ready' }}>
          <StatusDot on={props.status === 'ready'} hollow={props.status !== 'ready'} />
          <span>{t(STATUS_KEY[props.status])}</span>
        </span>
      </header>

      <div class="dl-fields">
        <For each={props.def.fields}>
          {(f) => {
            const id = `${uid}-${f.key}`
            return (
              <div class="dl-field">
                <label class="dl-lb" for={id}>{t(f.label)}</label>
                <Show when={f.kind === 'url'}>
                  <TextInput id={id} mono value={form[f.key] ?? ''} disabled={saving()} onInput={(v) => setVal(f.key, v)} />
                </Show>
                <Show when={f.kind === 'secret'}>
                  <div class="dl-secret-row">
                    <TextInput
                      id={id}
                      mono
                      type={showSecret() ? 'text' : 'password'}
                      value={form[f.key] ?? ''}
                      disabled={saving()}
                      onInput={(v) => setVal(f.key, v)}
                    />
                    <Checkbox checked={showSecret()} onChange={setShowSecret} label={t('dl.show')} disabled={saving()} />
                  </div>
                </Show>
                <Show when={f.kind === 'minutes'}>
                  <TextInput
                    id={id}
                    type="number"
                    min="0"
                    value={form[f.key] ?? ''}
                    disabled={saving()}
                    onInput={(v) => setVal(f.key, v)}
                  />
                  <div class="dl-hint">{t('dl.seedtime_hint')}</div>
                </Show>
                <Show when={f.kind === 'folder'}>
                  <div class="dl-folder-row">
                    <TextInput id={id} mono value={form[f.key] ?? ''} disabled={saving()} onInput={(v) => setVal(f.key, v)} />
                    <Button disabled={saving()} onClick={() => void browse(f)}>{t('offline.browse')}</Button>
                    <Button disabled={saving() || !form[f.key]} onClick={() => setVal(f.key, '')}>{t('dl.clear')}</Button>
                  </div>
                  <div class="dl-hint">{t('dl.driver_hint')}</div>
                </Show>
              </div>
            )
          }}
        </For>
      </div>

      <Show when={props.def.note}>
        {(note) => <p class="dl-note">{t(note())}</p>}
      </Show>

      <footer class="dl-card-foot">
        <Button variant="primary" disabled={saving()} onClick={() => void save()}>
          <Show when={saving()}><Spinner delay={0} /></Show>
          {t('dl.save_test')}
        </Button>
      </footer>
    </article>
  )
}

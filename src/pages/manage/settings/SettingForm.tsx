import { batch, createEffect, createMemo, createSignal, For, on, onCleanup, Show, type JSX } from 'solid-js'
import { settingDefault, settingDelete, settingList, settingSave, type SettingItem } from '~/api/admin'
import { account, refreshPublicSettings } from '~/state/session'
import { Button } from '~/ui/Button'
import { confirmDialog } from '~/ui/Dialog'
import { InfoBar, Spinner } from '~/ui/Feedback'
import { toast } from '~/ui/Toast'
import { setDirtyGuard } from '../context'
import { tm } from '../i18n'
import { ensureSettingDict } from './dict'
import { DeprecatedSettingsCard, SettingField } from './SettingField'

export interface SettingFormCtx {
  valueOf(key: string): string
  setValue(key: string, v: string): void
  itemOf(key: string): SettingItem | undefined
}

export interface SettingFormProps {
  group: number
  header?: (ctx: SettingFormCtx) => JSX.Element
  footer?: (ctx: SettingFormCtx) => JSX.Element
  renderField?: Record<string, (item: SettingItem, ctx: SettingFormCtx) => JSX.Element>
  validate?: (ctx: SettingFormCtx) => string | null
  onSaved?: (saved: SettingItem[]) => void
}

export function SettingForm(props: SettingFormProps) {
  const [items, setItems] = createSignal<SettingItem[]>([])
  const [draft, setDraft] = createSignal<Record<string, string>>({})
  const [loading, setLoading] = createSignal(true)
  const [loadedGroup, setLoadedGroup] = createSignal<number | null>(null)
  const [saving, setSaving] = createSignal(false)
  const [resetting, setResetting] = createSignal(false)
  const [deletingKey, setDeletingKey] = createSignal<string | null>(null)
  const [depOpen, setDepOpen] = createSignal(false)
  const [error, setError] = createSignal('')
  const [valErr, setValErr] = createSignal('')

  let loadSeq = 0
  let alertEl: HTMLDivElement | undefined

  const scrollAlertIntoView = () => {
    queueMicrotask(() => alertEl?.scrollIntoView?.({ block: 'nearest' }))
  }

  async function load(group: number): Promise<void> {
    const mine = ++loadSeq
    const who = account()
    setLoading(true)
    setError('')
    setValErr('')
    setDepOpen(false)
    const [resp] = await Promise.all([settingList(group), ensureSettingDict()])
    if (mine !== loadSeq || account() !== who) return
    if (resp.code === 200 && resp.data) {
      const sorted = [...resp.data].sort((a, b) => a.index - b.index)
      const nextDraft: Record<string, string> = {}
      for (const it of sorted) nextDraft[it.key] = it.value
      batch(() => {
        setItems(sorted)
        setDraft(nextDraft)
        setLoadedGroup(group)
        setLoading(false)
      })
    } else {
      batch(() => {
        setItems([])
        setDraft({})
        setError(resp.message || tm('mg.load_failed'))
        setLoadedGroup(group)
        setLoading(false)
      })
    }
  }

  createEffect(on(() => [props.group, account()] as const, ([g]) => void load(g)))

  const activeItems = createMemo(() => items().filter((it) => it.flag !== 3))
  const deprecatedItems = createMemo(() => items().filter((it) => it.flag === 3))

  const changedItems = createMemo<SettingItem[]>(() => {
    const d = draft()
    const out: SettingItem[] = []
    for (const it of activeItems()) {
      if (it.flag === 2) continue
      const next = d[it.key] ?? ''
      if (next !== it.value) out.push({ ...it, value: next })
    }
    return out
  })

  const dirty = () => changedItems().length > 0

  const ctx: SettingFormCtx = {
    valueOf: (key) => draft()[key] ?? '',
    setValue: (key, v) => {
      setDraft((prev) => (prev[key] === v ? prev : { ...prev, [key]: v }))
      setValErr('')
    },
    itemOf: (key) => items().find((it) => it.key === key),
  }

  setDirtyGuard(async () => {
    if (!dirty()) return true
    return confirmDialog({
      title: tm('mg.unsaved_title'),
      message: tm('mg.unsaved_msg'),
      okText: tm('mg.discard'),
      danger: true,
    })
  })

  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (!dirty()) return
    e.preventDefault()
    e.returnValue = ''
  }
  window.addEventListener('beforeunload', onBeforeUnload)
  onCleanup(() => {
    setDirtyGuard(null)
    window.removeEventListener('beforeunload', onBeforeUnload)
  })

  async function onSubmit(e: Event): Promise<void> {
    e.preventDefault()
    if (!dirty() || saving() || resetting()) return
    if (props.validate) {
      const msg = props.validate(ctx)
      if (msg) {
        setValErr(msg)
        toast.error(msg)
        scrollAlertIntoView()
        return
      }
    }
    const toSave = changedItems()
    const who = account()
    const g = props.group
    setSaving(true)
    setError('')
    setValErr('')
    try {
      const r = await settingSave(toSave)
      if (account() !== who || props.group !== g) return
      if (r.code === 200) {
        const savedMap = new Map(toSave.map((it) => [it.key, it.value]))
        setItems((prev) => prev.map((it) => (savedMap.has(it.key) ? { ...it, value: savedMap.get(it.key)! } : it)))
        await refreshPublicSettings()
        if (account() !== who || props.group !== g) return
        toast.success(tm('mg.saved'))
        props.onSaved?.(toSave)
      } else {
        setError(r.message || tm('mg.load_failed'))
        scrollAlertIntoView()
      }
    } finally {
      if (account() === who) setSaving(false)
    }
  }

  async function onResetDefaults(): Promise<void> {
    if (saving() || resetting()) return
    const who = account()
    const g = props.group
    setResetting(true)
    setError('')
    setValErr('')
    try {
      const r = await settingDefault(g)
      if (account() !== who || props.group !== g) return
      if (r.code === 200 && r.data) {
        const defMap = new Map(r.data.map((it) => [it.key, it.value]))
        setDraft((prev) => {
          const next = { ...prev }
          for (const it of activeItems()) {
            if (it.flag !== 2 && defMap.has(it.key)) next[it.key] = defMap.get(it.key)!
          }
          return next
        })
        toast.info(tm('settings.defaults_loaded'))
      } else {
        setError(r.message || tm('mg.load_failed'))
        scrollAlertIntoView()
      }
    } finally {
      if (account() === who) setResetting(false)
    }
  }

  async function onDeleteDeprecated(it: SettingItem): Promise<void> {
    if (deletingKey()) return
    const ok = await confirmDialog({
      title: tm('settings.delete_deprecated_title'),
      message: tm('settings.delete_deprecated_msg', { key: it.key }),
      okText: tm('mg.delete'),
      danger: true,
    })
    if (!ok) return
    const who = account()
    const g = props.group
    setDeletingKey(it.key)
    try {
      const r = await settingDelete(it.key)
      if (account() !== who || props.group !== g) return
      if (r.code === 200) {
        setItems((prev) => prev.filter((x) => x.key !== it.key))
        setDraft((prev) => {
          const next = { ...prev }
          delete next[it.key]
          return next
        })
        toast.success(tm('settings.deleted_ok'))
      } else {
        toast.error(r.message || tm('mg.load_failed'))
      }
    } finally {
      if (account() === who) setDeletingKey(null)
    }
  }

  const bannerErr = () => valErr() || error()

  return (
    <form class="mg-sform" onSubmit={(e) => void onSubmit(e)} novalidate>
      <Show when={bannerErr()}>
        {(msg) => (
          <div ref={alertEl} class="mg-alert-box mg-alert-danger">
            <InfoBar role="alert">{msg()}</InfoBar>
          </div>
        )}
      </Show>

      <Show when={!loading() && loadedGroup() === props.group} fallback={<div class="fp-center"><Spinner /></div>}>
        {props.header?.(ctx)}

        <div class="mg-card">
          <Show when={activeItems().length > 0} fallback={<p class="mg-muted">{tm('settings.empty')}</p>}>
            <div class="mg-fields">
              <For each={activeItems()}>
                {(it) =>
                  props.renderField?.[it.key] ? (
                    props.renderField[it.key]!(it, ctx)
                  ) : (
                    <SettingField item={it} value={ctx.valueOf(it.key)} onChange={(v) => ctx.setValue(it.key, v)} />
                  )
                }
              </For>
            </div>
          </Show>
        </div>

        {props.footer?.(ctx)}

        <DeprecatedSettingsCard
          items={deprecatedItems()}
          open={depOpen()}
          deletingKey={deletingKey()}
          onToggle={() => setDepOpen((v) => !v)}
          onDelete={(it) => void onDeleteDeprecated(it)}
        />

        <div class="mg-sticky-bar">
          <Button type="submit" variant="primary" disabled={!dirty() || saving() || resetting()}>
            {tm('mg.save_changes')}
          </Button>
          <Button disabled={saving() || resetting()} onClick={() => void onResetDefaults()}>
            {tm('mg.reset_defaults')}
          </Button>
        </div>
      </Show>
    </form>
  )
}

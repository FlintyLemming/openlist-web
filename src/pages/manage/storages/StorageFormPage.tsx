import { createEffect, createMemo, createSignal, For, on, onCleanup, Show } from 'solid-js'
import {
  driverInfo,
  driverNames,
  storageCreate,
  storageGet,
  storageUpdate,
  type DriverInfo,
  type Storage,
} from '~/api/storage'
import { buildInitialStorage, serializeStorage, validateStorageForm } from '~/lib/driver-form'
import { invalidateRootIcons } from '~/pages/files/rootIcons'
import { dir } from '~/state/files'
import { navigate } from '~/state/router'
import { account, onAccountReset } from '~/state/session'
import { Button } from '~/ui/Button'
import { confirmDialog } from '~/ui/Dialog'
import { InfoBar, Spinner } from '~/ui/Feedback'
import { resetTree } from '~/ui/FolderTree'
import { toast } from '~/ui/Toast'
import { confirmLeave, setDirtyGuard } from '../context'
import { tm } from '../i18n'
import { DriverPicker } from './DriverPicker'
import { commonFieldHelp, commonFieldLabel, commonOptionLabel, DynamicField } from './DynamicField'
import {
  driverFieldHelp,
  driverFieldLabel,
  driverOptionLabel,
  driversDict,
  ensureDriversDict,
  parseDriverAlert,
} from './driverLabels'

let pendingCreateError: { id: number; message: string; who: string } | null = null
onAccountReset(() => {
  pendingCreateError = null
})

function afterMutation(): void {
  dir.invalidateTree('/')
  resetTree('/')
  invalidateRootIcons()
}

export default function StorageFormPage(props: { id?: number }) {
  const isEdit = () => props.id !== undefined
  const [drivers, setDrivers] = createSignal<string[]>([])
  const [driver, setDriver] = createSignal('')
  const [info, setInfo] = createSignal<DriverInfo | null>(null)
  const [common, setCommon] = createSignal<Storage | null>(null)
  const [addition, setAddition] = createSignal<Record<string, unknown>>({})
  const [fieldErrors, setFieldErrors] = createSignal<Record<string, string>>({})
  const [error, setError] = createSignal('')
  const [loading, setLoading] = createSignal(true)
  const [loadingDriver, setLoadingDriver] = createSignal(false)
  const [saving, setSaving] = createSignal(false)
  const [dirty, setDirty] = createSignal(false)

  let alive = true
  let loadSeq = 0
  let driverSeq = 0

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
    alive = false
    setDirtyGuard(null)
    window.removeEventListener('beforeunload', onBeforeUnload)
  })

  async function goBack(): Promise<void> {
    if (!(await confirmLeave())) return
    navigate('/@manage/storages')
  }

  async function initPage(id: number | undefined): Promise<void> {
    const mine = ++loadSeq
    const who = account()
    setLoading(true)
    setDirty(false)
    setFieldErrors({})
    setInfo(null)
    setCommon(null)
    setAddition({})

    let carryErr = ''
    if (id !== undefined && pendingCreateError && pendingCreateError.id === id && pendingCreateError.who === who) {
      carryErr = pendingCreateError.message
      pendingCreateError = null
    }
    setError(carryErr)

    if (id === undefined) {
      setDriver('')
      const [namesResp] = await Promise.all([driverNames(), ensureDriversDict().catch(() => {})])
      if (!alive || mine !== loadSeq || account() !== who) return
      setLoading(false)
      if (namesResp.code === 200 && namesResp.data) setDrivers(namesResp.data)
      else setError(namesResp.message || tm('mg.load_failed'))
      return
    }

    const [stResp] = await Promise.all([storageGet(id), ensureDriversDict().catch(() => {})])
    if (!alive || mine !== loadSeq || account() !== who) return
    if (stResp.code !== 200 || !stResp.data) {
      setLoading(false)
      setError(stResp.message || tm('mg.load_failed'))
      return
    }
    const existing = stResp.data
    setDriver(existing.driver)
    const infoResp = await driverInfo(existing.driver)
    if (!alive || mine !== loadSeq || account() !== who) return
    setLoading(false)
    if (infoResp.code !== 200 || !infoResp.data) {
      setError(infoResp.message || tm('mg.load_failed'))
      return
    }
    const built = buildInitialStorage(infoResp.data, existing)
    setInfo(infoResp.data)
    setCommon(built.common)
    setAddition(built.addition)
    if (!carryErr && existing.status && existing.status !== 'work' && existing.status !== 'disabled') {
      setError(existing.status)
    }
  }

  createEffect(on(() => [props.id, account()] as const, ([id]) => void initPage(id)))

  async function selectDriver(name: string): Promise<void> {
    const mine = ++driverSeq
    const who = account()
    setDriver(name)
    setDirty(true)
    setLoadingDriver(true)
    setFieldErrors({})
    setError('')
    const r = await driverInfo(name)
    if (!alive || mine !== driverSeq || account() !== who) return
    setLoadingDriver(false)
    if (r.code !== 200 || !r.data) {
      setInfo(null)
      setCommon(null)
      setError(r.message || tm('mg.load_failed'))
      return
    }
    const built = buildInitialStorage(r.data)
    setInfo(r.data)
    setCommon(built.common)
    setAddition(built.addition)
  }

  const driverAlert = createMemo(() => {
    const cur = info()
    return cur ? parseDriverAlert(driversDict(), driver(), cur.config.alert) : null
  })

  const errorText = (code: string | undefined): string | undefined =>
    !code ? undefined : code === 'mount_path_slash' ? tm('storages.mount_path_slash') : tm('mg.required')

  const updateCommon = (name: string, val: string | number | boolean) => {
    setCommon((prev) => (prev ? ({ ...prev, [name]: val } as Storage) : prev))
    setDirty(true)
    setFieldErrors((e) => (e[name] ? { ...e, [name]: '' } : e))
  }

  const updateAddition = (name: string, val: string | number | boolean) => {
    setAddition((prev) => ({ ...prev, [name]: val }))
    setDirty(true)
    setFieldErrors((e) => (e[name] ? { ...e, [name]: '' } : e))
  }

  async function onSubmit(e: Event): Promise<void> {
    e.preventDefault()
    const curInfo = info()
    const curCommon = common()
    if (!curInfo || !curCommon || saving()) return

    const errs = validateStorageForm(curCommon, addition(), curInfo)
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs)
      return
    }
    const payload = serializeStorage(curCommon, addition(), curInfo)
    const who = account()
    setSaving(true)
    setError('')
    try {
      if (isEdit()) {
        const r = await storageUpdate(payload)
        if (account() !== who) return
        if (r.code === 200) {
          afterMutation()
          if (!alive) return
          setDirty(false)
          toast.success(tm('mg.saved'))
          navigate('/@manage/storages')
        } else if (alive) {
          setError(r.message || tm('mg.load_failed'))
        }
      } else {
        const r = await storageCreate(payload)
        if (account() !== who) return
        if (r.code === 200) {
          afterMutation()
          if (!alive) return
          setDirty(false)
          toast.success(tm('storages.created_ok'))
          navigate('/@manage/storages')
        } else {
          if (!alive) return
          const msg = r.message || tm('mg.load_failed')
          setError(msg)
          if (r.data?.id) {
            setDirty(false)
            pendingCreateError = { id: r.data.id, message: msg, who }
            navigate(`/@manage/storages/${r.data.id}`, { replace: true })
          }
        }
      }
    } finally {
      if (alive && account() === who) setSaving(false)
    }
  }

  return (
    <form class="mg-sform" onSubmit={(e) => void onSubmit(e)} novalidate>
      <div class="mg-head">
        <h1 class="mg-title">{isEdit() ? tm('manage.storage_edit') : tm('manage.storage_new')}</h1>
        <Button onClick={() => void goBack()}>{tm('storages.back')}</Button>
      </div>

      <Show when={error()}>
        {(msg) => (
          <div class="mg-alert-box mg-alert-danger">
            <InfoBar role="alert">{msg()}</InfoBar>
          </div>
        )}
      </Show>

      <Show when={!loading()} fallback={<div class="fp-center"><Spinner /></div>}>
        <div class="mg-card">
          <DriverPicker
            drivers={drivers()}
            dict={driversDict()}
            value={driver()}
            disabled={isEdit()}
            onSelect={(d) => void selectDriver(d)}
          />
          <Show when={driverAlert()}>
            {(a) => (
              <div class={`mg-alert-box mg-alert-${a().level}`}>
                <InfoBar>{a().message}</InfoBar>
              </div>
            )}
          </Show>
        </div>

        <Show when={loadingDriver()}>
          <div class="fp-center"><Spinner /></div>
        </Show>

        <Show when={info() && common()}>
          <div class="mg-card">
            <h2 class="mg-card-title">{tm('storages.common_section')}</h2>
            <div class="mg-fgrid">
              <For each={info()!.common}>
                {(it) => (
                  <DynamicField
                    item={it}
                    label={commonFieldLabel(it.name)}
                    help={commonFieldHelp(it.name, it.help)}
                    optionLabel={(opt) => commonOptionLabel(it.name, opt)}
                    value={(common() as unknown as Record<string, unknown>)[it.name]}
                    error={errorText(fieldErrors()[it.name])}
                    onChange={(v) => updateCommon(it.name, v)}
                  />
                )}
              </For>
            </div>
          </div>

          <Show when={info()!.additional.length > 0}>
            <div class="mg-card">
              <h2 class="mg-card-title">{tm('storages.driver_section')}</h2>
              <div class="mg-fgrid">
                <For each={info()!.additional}>
                  {(it) => (
                    <DynamicField
                      item={it}
                      label={driverFieldLabel(driversDict(), driver(), it.name)}
                      help={driverFieldHelp(driversDict(), driver(), it.name, it.help)}
                      optionLabel={(opt) => driverOptionLabel(driversDict(), driver(), it.name, opt)}
                      value={addition()[it.name]}
                      error={errorText(fieldErrors()[it.name])}
                      onChange={(v) => updateAddition(it.name, v)}
                    />
                  )}
                </For>
              </div>
            </div>
          </Show>

          <div class="mg-sticky-bar">
            <Button type="submit" variant="primary" disabled={saving()}>
              {isEdit() ? tm('mg.save') : tm('storages.create_btn')}
            </Button>
            <Button onClick={() => void goBack()}>{tm('storages.back')}</Button>
          </div>
        </Show>
      </Show>
    </form>
  )
}

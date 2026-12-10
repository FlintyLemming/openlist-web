import { createEffect, createSignal, For, on, Show } from 'solid-js'
import {
  storageDelete,
  storageDisable,
  storageEnable,
  storageList,
  storageLoadAll,
  type Storage,
} from '~/api/storage'
import { formatDate, formatSize } from '~/lib/format'
import { invalidateRootIcons } from '~/pages/files/rootIcons'
import { dir } from '~/state/files'
import { navigate } from '~/state/router'
import { account } from '~/state/session'
import { Button } from '~/ui/Button'
import { confirmDialog } from '~/ui/Dialog'
import { InfoBar, Spinner, StatusDot } from '~/ui/Feedback'
import { resetTree } from '~/ui/FolderTree'
import { toast } from '~/ui/Toast'
import { tm } from '../i18n'
import { driverDisplayName, driversDict, ensureDriversDict } from './driverLabels'

function afterStorageMutation(): void {
  dir.invalidateTree('/')
  resetTree('/')
  invalidateRootIcons()
}

type Details = NonNullable<Storage['mount_details']>

/** Only drivers that report capacity get it, and only while 在管理页隐藏存储空间详情 is off. */
const hasSpace = (d: Storage['mount_details']): d is Details => (d?.total_space ?? 0) > 0

/** Free space and a usage bar, red once less than a tenth is left (as the original frontend marks it). */
function StorageSpace(props: { d: Details }) {
  const total = () => props.d.total_space
  const free = () => Math.min(total(), Math.max(0, props.d.free_space))
  const pct = () => ((total() - free()) / total()) * 100
  // A size in one piece: a phone's card breaks the line between the sizes, never inside "953.74 GB".
  const size = (n: number) => formatSize(n).replace(' ', '\u00a0')
  return (
    <span class="mg-space" title={tm('storages.space_used', { pct: Math.round(pct()) })}>
      <span class="meter" classList={{ full: free() / total() < 0.1 }} aria-hidden="true">
        <i style={{ width: `${pct()}%` }} />
      </span>
      <span>{tm('storages.space_free', { free: size(free()), total: size(total()) })}</span>
    </span>
  )
}

export default function StoragesPage() {
  const [items, setItems] = createSignal<Storage[]>([])
  const [loading, setLoading] = createSignal(true)
  const [loadError, setLoadError] = createSignal<string | null>(null)
  const [busy, setBusy] = createSignal<number | 'all' | null>(null)
  // The column comes and goes with the server setting: hidden, the list carries no capacity at all.
  const showSpace = () => items().some((s) => hasSpace(s.mount_details))
  let seq = 0

  async function load(): Promise<void> {
    const mine = ++seq
    const who = account()
    setLoading(true)
    setLoadError(null)
    const [r] = await Promise.all([storageList(), ensureDriversDict().catch(() => {})])
    if (mine !== seq || account() !== who) return
    setLoading(false)
    if (r.code === 200 && r.data) {
      setItems(r.data.content ?? [])
    } else {
      setLoadError(r.message || tm('mg.load_failed'))
    }
  }

  void load()
  createEffect(on(account, () => void load(), { defer: true }))

  async function onToggle(s: Storage): Promise<void> {
    const who = account()
    setBusy(s.id)
    const r = s.disabled ? await storageEnable(s.id) : await storageDisable(s.id)
    if (account() !== who) return
    setBusy(null)
    if (r.code === 200) {
      afterStorageMutation()
      toast.success(s.disabled ? tm('storages.enabled_ok') : tm('storages.disabled_ok'))
      void load()
    } else {
      toast.error(r.message || tm('mg.load_failed'))
    }
  }

  async function onDelete(s: Storage): Promise<void> {
    const ok = await confirmDialog({
      title: tm('mg.confirm_delete'),
      message: tm('storages.delete_confirm', { path: s.mount_path }),
      okText: tm('mg.delete'),
      danger: true,
    })
    if (!ok) return
    const who = account()
    setBusy(s.id)
    const r = await storageDelete(s.id)
    if (account() !== who) return
    setBusy(null)
    if (r.code === 200) {
      afterStorageMutation()
      toast.success(tm('storages.deleted_ok'))
      void load()
    } else {
      toast.error(r.message || tm('mg.load_failed'))
    }
  }

  async function onLoadAll(): Promise<void> {
    const who = account()
    setBusy('all')
    const r = await storageLoadAll()
    if (account() !== who) return
    setBusy(null)
    if (r.code === 200) {
      afterStorageMutation()
      toast.success(tm('storages.load_all_ok'))
      void load()
    } else {
      toast.error(r.message || tm('mg.load_failed'))
    }
  }

  return (
    <>
      <div class="bar2 mg-bar" role="toolbar" aria-label={tm('manage.storages')}>
        <Button variant="primary" icon="plus" onClick={() => navigate('/@manage/storages/new')}>
          {tm('manage.storage_new')}
        </Button>
        <Button icon="retry" disabled={busy() !== null} onClick={() => void onLoadAll()}>
          {tm('storages.load_all')}
        </Button>
        <div class="sp" />
        <Button icon="refresh" disabled={loading()} onClick={() => void load()}>
          {tm('mg.refresh')}
        </Button>
      </div>
      <Show when={loadError()}>
        {(err) => (
          <InfoBar role="alert">
            <span>{err()}</span>
          </InfoBar>
        )}
      </Show>
      <Show
        when={items().length > 0 || !loading()}
        fallback={
          <div class="fp-center">
            <Spinner />
          </div>
        }
      >
        <Show
          when={items().length > 0}
          fallback={
            <Show when={!loadError()}>
              <div class="mg-st-empty">{tm('storages.empty')}</div>
            </Show>
          }
        >
          <div class="mg-table-wrap">
            <table class="mg-table">
              <thead>
                <tr>
                  <th>{tm('storages.mount_path')}</th>
                  <th>{tm('storages.driver')}</th>
                  <th>{tm('mg.status')}</th>
                  <Show when={showSpace()}>
                    <th>{tm('storages.space')}</th>
                  </Show>
                  <th class="num">{tm('storages.order')}</th>
                  <th>{tm('mg.remark')}</th>
                  <th>{tm('storages.modified')}</th>
                  <th class="num">{tm('mg.actions')}</th>
                </tr>
              </thead>
              <tbody>
                <For each={items()}>
                  {(s) => (
                    <tr>
                      <td data-label={tm('storages.mount_path')} class="mono" title={s.mount_path}>{s.mount_path}</td>
                      <td data-label={tm('storages.driver')}>{driversDict() ? driverDisplayName(driversDict(), s.driver) || s.driver : s.driver}</td>
                      <td data-label={tm('mg.status')}>
                        <Show
                          when={!s.disabled}
                          fallback={
                            <span class="mg-st-col">
                              <span class="mg-st off">
                                <StatusDot on={false} hollow />
                                {tm('mg.disabled')}
                              </span>
                              <Show when={s.status && s.status !== 'work' && s.status !== 'disabled'}>
                                <span class="mg-st-err" title={s.status}>
                                  {s.status}
                                </span>
                              </Show>
                            </span>
                          }
                        >
                          <Show
                            when={s.status === 'work'}
                            fallback={
                              <span class="mg-st-err" title={s.status}>
                                {s.status || tm('storages.status_error')}
                              </span>
                            }
                          >
                            <span class="mg-st ok">
                              <StatusDot on={true} />
                              {tm('storages.status_work')}
                            </span>
                          </Show>
                        </Show>
                      </td>
                      <Show when={showSpace()}>
                        <td data-label={tm('storages.space')} class="muted mg-space-cell">
                          <Show when={hasSpace(s.mount_details) && s.mount_details} fallback={<span class="mg-dim">—</span>}>
                            {(d) => <StorageSpace d={d()} />}
                          </Show>
                        </td>
                      </Show>
                      <td data-label={tm('storages.order')} class="num">{s.order}</td>
                      <td data-label={tm('mg.remark')} class="muted" title={s.remark || undefined}>{s.remark || <span class="mg-dim">—</span>}</td>
                      <td data-label={tm('storages.modified')} class="muted">{formatDate(s.modified)}</td>
                      <td class="mg-act-cell">
                        <div class="mg-sh-acts mg-acts-end">
                          <Button onClick={() => navigate(`/@manage/storages/${s.id}`)}>{tm('mg.edit')}</Button>
                          <Button disabled={busy() === s.id} onClick={() => void onToggle(s)}>
                            {s.disabled ? tm('mg.enable') : tm('mg.disable')}
                          </Button>
                          <Button disabled={busy() === s.id} onClick={() => void onDelete(s)}>
                            {tm('mg.delete')}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </Show>
      </Show>
      <div class="stat">
        <span>{tm('mg.total_items', { n: items().length })}</span>
      </div>
    </>
  )
}

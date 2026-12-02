import { createEffect, createMemo, createSignal, For, on, onCleanup, Show } from 'solid-js'
import { metaDelete, metaList, type Meta } from '~/api/meta'
import type { User } from '~/api/types'
import { userList } from '~/api/user'
import { dir } from '~/state/files'
import { account } from '~/state/session'
import { Button } from '~/ui/Button'
import { confirmDialog } from '~/ui/Dialog'
import { InfoBar, Spinner } from '~/ui/Feedback'
import { toast } from '~/ui/Toast'
import { tm } from '../i18n'
import { metaDialog } from './MetaDialog'

function countHideRules(hide: string): number {
  return hide.split(/\r?\n/).filter((line) => line.trim() !== '').length
}

function formatUserIds(ids: readonly number[], names: Map<number, string>): string {
  return ids.map((id) => names.get(id) ?? `#${id}`).join(', ')
}

function SubBadge(props: { on: boolean }) {
  return (
    <Show when={props.on}>
      <span class="mg-m-sub">{tm('metas.sub_badge')}</span>
    </Show>
  )
}

export default function MetasPage() {
  const [items, setItems] = createSignal<Meta[]>([])
  const [users, setUsers] = createSignal<User[]>([])
  const [loading, setLoading] = createSignal(true)
  const [loadError, setLoadError] = createSignal('')
  const [busyId, setBusyId] = createSignal<number | null>(null)

  let seq = 0
  let alive = true
  onCleanup(() => {
    alive = false
  })

  const userMap = createMemo(() => new Map(users().map((u) => [u.id, u.username])))

  async function load(): Promise<void> {
    const mine = ++seq
    const who = account()
    setLoading(true)
    setLoadError('')
    const [mResp, uResp] = await Promise.all([metaList(), userList()])
    if (!alive || mine !== seq || account() !== who) return
    setLoading(false)
    if (uResp.code === 200 && uResp.data) setUsers(uResp.data.content ?? [])
    if (mResp.code === 200 && mResp.data) {
      setItems(mResp.data.content ?? [])
    } else {
      setLoadError(mResp.message || tm('mg.load_failed'))
    }
  }

  void load()
  createEffect(on(account, () => void load(), { defer: true }))

  async function onCreate(): Promise<void> {
    const who = account()
    const changed = await metaDialog({ users })
    if (!alive || account() !== who) return
    if (changed) void load()
  }

  async function onEdit(m: Meta): Promise<void> {
    const who = account()
    const changed = await metaDialog({ meta: m, users })
    if (!alive || account() !== who) return
    if (changed) void load()
  }

  async function onDelete(m: Meta): Promise<void> {
    if (busyId() !== null) return
    const ok = await confirmDialog({
      title: tm('mg.confirm_delete'),
      message: tm('metas.delete_confirm', { path: m.path }),
      okText: tm('mg.delete'),
      danger: true,
    })
    if (!ok || !alive) return
    const who = account()
    setBusyId(m.id)
    const r = await metaDelete(m.id)
    if (!alive || account() !== who) return
    setBusyId(null)
    if (r.code !== 200) {
      toast.error(r.message || tm('mg.load_failed'))
      return
    }
    dir.invalidateTree('/')
    toast.success(tm('metas.deleted_ok'))
    void load()
  }

  return (
    <>
      <div class="bar2 mg-bar" role="toolbar" aria-label={tm('manage.metas')}>
        <Button variant="primary" icon="plus" onClick={() => void onCreate()}>
          {tm('metas.new')}
        </Button>
        <span class="sp" />
        <Button icon="refresh" disabled={loading()} onClick={() => void load()}>
          {tm('mg.refresh')}
        </Button>
      </div>

      <Show when={loadError()}>
        <InfoBar role="alert">{loadError()}</InfoBar>
      </Show>

      <Show
        when={!loading() || items().length > 0}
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
              <div class="mg-st-empty">{tm('metas.empty')}</div>
            </Show>
          }
        >
          <div class="mg-table-wrap">
            <table class="mg-table">
              <thead>
                <tr>
                  <th>{tm('metas.path')}</th>
                  <th>{tm('metas.password')}</th>
                  <th>{tm('metas.write')}</th>
                  <th>{tm('metas.hide')}</th>
                  <th>{tm('metas.docs')}</th>
                  <th>{tm('metas.users')}</th>
                  <th>{tm('mg.actions')}</th>
                </tr>
              </thead>
              <tbody>
                <For each={items()}>
                  {(m) => {
                    const hideCount = () => countHideRules(m.hide)
                    const hasHeader = () => m.header.trim().length > 0
                    const hasReadme = () => m.readme.trim().length > 0
                    const readText = () => formatUserIds(m.read_users, userMap())
                    const writeText = () => formatUserIds(m.write_users, userMap())
                    const usersTitle = () =>
                      [
                        m.read_users.length ? `${tm('metas.read_short')}: ${readText()}` : '',
                        m.write_users.length ? `${tm('metas.write_short')}: ${writeText()}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    return (
                      <tr>
                        <td data-label={tm('metas.path')} class="mg-mono" title={m.path}>{m.path}</td>
                        <td data-label={tm('metas.password')}>
                          <Show when={m.password} fallback={<span class="mg-dim">{tm('mg.none')}</span>}>
                            <span class="mg-m-cell">
                              <span>{tm('metas.set')}</span>
                              <SubBadge on={m.p_sub} />
                            </span>
                          </Show>
                        </td>
                        <td data-label={tm('metas.write')}>
                          <Show when={m.write} fallback={<span class="mg-dim">{tm('mg.no')}</span>}>
                            <span class="mg-m-cell">
                              <span>{tm('mg.yes')}</span>
                              <SubBadge on={m.w_sub} />
                            </span>
                          </Show>
                        </td>
                        <td data-label={tm('metas.hide')}>
                          <Show when={hideCount() > 0} fallback={<span class="mg-dim">{tm('mg.none')}</span>}>
                            <span class="mg-m-cell">
                              <span>{tm('metas.hide_count', { n: hideCount() })}</span>
                              <SubBadge on={m.h_sub} />
                            </span>
                          </Show>
                        </td>
                        <td data-label={tm('metas.docs')}>
                          <Show when={hasHeader() || hasReadme()} fallback={<span class="mg-dim">{tm('mg.none')}</span>}>
                            <span class="mg-m-cell">
                              <Show when={hasHeader()}>
                                <span>{tm('metas.doc_header')}</span>
                                <SubBadge on={m.header_sub} />
                              </Show>
                              <Show when={hasReadme()}>
                                <span>{tm('metas.doc_readme')}</span>
                                <SubBadge on={m.r_sub} />
                              </Show>
                            </span>
                          </Show>
                        </td>
                        <td data-label={tm('metas.users')} title={usersTitle() || undefined}>
                          <Show
                            when={m.read_users.length > 0 || m.write_users.length > 0}
                            fallback={<span class="mg-dim">{tm('mg.none')}</span>}
                          >
                            <span class="mg-m-cell">
                              <Show when={m.read_users.length > 0}>
                                <span>{`${tm('metas.read_short')}: ${readText()}`}</span>
                                <SubBadge on={m.read_users_sub} />
                              </Show>
                              <Show when={m.write_users.length > 0}>
                                <span>{`${tm('metas.write_short')}: ${writeText()}`}</span>
                                <SubBadge on={m.write_users_sub} />
                              </Show>
                            </span>
                          </Show>
                        </td>
                        <td class="mg-act-cell">
                          <div class="mg-sh-acts">
                            <Button disabled={busyId() === m.id} onClick={() => void onEdit(m)}>
                              {tm('mg.edit')}
                            </Button>
                            <Button disabled={busyId() === m.id} onClick={() => void onDelete(m)}>
                              {tm('mg.delete')}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  }}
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

import { createMemo, For, Show } from 'solid-js'
import { appConfig } from '~/config'
import { SETTING_GROUPS, type ManageRoute, type SettingGroupSlug } from '~/shell/nav'
import { hrefFor, navigate } from '~/state/router'
import { isAdmin, Perm, permBit } from '~/state/session'
import { Select } from '~/ui/Field'
import { Icon, type IconName } from '~/ui/Icon'
import { confirmLeave } from './context'
import { tm, type ManageKey } from './i18n'

export const SETTING_KEY: Record<SettingGroupSlug, ManageKey> = {
  site: 'manage.settings_site',
  style: 'manage.settings_style',
  preview: 'manage.settings_preview',
  global: 'manage.settings_global',
  sso: 'manage.settings_sso',
  ldap: 'manage.settings_ldap',
  s3: 'manage.settings_s3',
  ftp: 'manage.settings_ftp',
  traffic: 'manage.settings_traffic',
}

export function activeHref(r: ManageRoute): string {
  switch (r.page) {
    case 'profile': return '/@manage'
    case 'shares': return '/@manage/shares'
    case 'storages':
    case 'storage-new':
    case 'storage-edit': return '/@manage/storages'
    case 'users': return '/@manage/users'
    case 'metas': return '/@manage/metas'
    case 'settings': return `/@manage/settings/${r.group}`
    case 'indexes': return '/@manage/indexes'
    case 'backup': return '/@manage/backup'
    case 'about': return '/@manage/about'
  }
}

const currentPath = (sub: string) => (sub ? `/@manage/${sub}` : '/@manage')

async function go(href: string, sub: string): Promise<void> {
  if (href === currentPath(sub)) return
  if (!(await confirmLeave())) return
  navigate(href)
}

function SideLink(props: { href: string; active: string; sub: string; icon?: IconName; label: string; indent?: boolean }) {
  const on = () => props.active === props.href
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    void go(props.href, props.sub)
  }
  return (
    <a
      class="ti"
      classList={{ on: on(), 'mg-sub': !!props.indent }}
      href={hrefFor(appConfig.basePath, props.href)}
      aria-current={on() ? 'page' : undefined}
      onClick={onClick}
    >
      <Show when={props.icon}>{(ico) => <Icon name={ico()} size={14} />}</Show>
      <span class="tn">{props.label}</span>
    </a>
  )
}

export function ManageSide(props: { route: ManageRoute; sub: string }) {
  const active = () => activeHref(props.route)
  const canShares = () => isAdmin() || permBit(Perm.Share)

  return (
    <aside class="side mg-side" aria-label={tm('manage.nav')}>
      <SideLink href="/@manage" active={active()} sub={props.sub} icon="user" label={tm('manage.profile')} />
      <Show when={canShares()}>
        <SideLink href="/@manage/shares" active={active()} sub={props.sub} icon="share" label={tm('manage.shares')} />
      </Show>

      <Show when={isAdmin()}>
        <div class="mg-sep" role="separator" />
        <SideLink href="/@manage/storages" active={active()} sub={props.sub} icon="database" label={tm('manage.storages')} />
        <SideLink href="/@manage/users" active={active()} sub={props.sub} icon="users" label={tm('manage.users')} />
        <SideLink href="/@manage/metas" active={active()} sub={props.sub} icon="tag" label={tm('manage.metas')} />
        <div class="mg-sh">
          <Icon name="gear" size={14} />
          <span>{tm('manage.settings')}</span>
        </div>
        <For each={SETTING_GROUPS}>
          {(g) => (
            <SideLink
              href={`/@manage/settings/${g}`}
              active={active()}
              sub={props.sub}
              label={tm(SETTING_KEY[g])}
              indent
            />
          )}
        </For>
        <SideLink href="/@manage/indexes" active={active()} sub={props.sub} icon="search" label={tm('manage.indexes')} />
        <SideLink href="/@manage/backup" active={active()} sub={props.sub} icon="archive" label={tm('manage.backup')} />
      </Show>

      <SideLink href="/@manage/about" active={active()} sub={props.sub} icon="info" label={tm('manage.about')} />
    </aside>
  )
}

/** Narrow-screen top dropdown replacing ManageSide below 768px (spec §15). */
export function ManageNavSelect(props: { route: ManageRoute; sub: string }) {
  const selectValue = () => {
    const r = props.route
    if (r.page === 'storage-new') return '/@manage/storages/new'
    if (r.page === 'storage-edit') return `/@manage/storages/${r.id}`
    return activeHref(r)
  }

  const options = createMemo(() => {
    const out: { value: string; label: string }[] = [{ value: '/@manage', label: tm('manage.profile') }]
    if (isAdmin() || permBit(Perm.Share)) out.push({ value: '/@manage/shares', label: tm('manage.shares') })
    if (isAdmin()) {
      out.push({ value: '/@manage/storages', label: tm('manage.storages') })
      if (props.route.page === 'storage-new') {
        out.push({
          value: '/@manage/storages/new',
          label: `${tm('manage.storages')} · ${tm('manage.storage_new')}`,
        })
      } else if (props.route.page === 'storage-edit') {
        out.push({
          value: `/@manage/storages/${props.route.id}`,
          label: `${tm('manage.storages')} · ${tm('manage.storage_edit')}`,
        })
      }
      out.push(
        { value: '/@manage/users', label: tm('manage.users') },
        { value: '/@manage/metas', label: tm('manage.metas') },
      )
      const prefix = tm('manage.settings')
      for (const g of SETTING_GROUPS) {
        out.push({ value: `/@manage/settings/${g}`, label: `${prefix} · ${tm(SETTING_KEY[g])}` })
      }
      out.push(
        { value: '/@manage/indexes', label: tm('manage.indexes') },
        { value: '/@manage/backup', label: tm('manage.backup') },
      )
    }
    out.push({ value: '/@manage/about', label: tm('manage.about') })
    return out
  })

  return (
    <div class="mg-nav-mobile">
      <Select
        aria-label={tm('manage.nav')}
        value={selectValue()}
        options={options()}
        onChange={(href) => void go(href, props.sub)}
      />
    </div>
  )
}

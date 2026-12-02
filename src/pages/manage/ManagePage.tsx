import { createEffect, createMemo, Match, onCleanup, Show, Switch } from 'solid-js'
import { lazyPage } from '~/shell/LazyPage'
import { parseManageSub, type ManageRoute, type SettingGroupSlug } from '~/shell/nav'
import { narrow } from '~/state/viewport'
import { setFocusHome } from '~/ui/focus'
import { ensureManageDict, tm } from './i18n'
import { ManageNavSelect, ManageSide, SETTING_KEY } from './ManageSide'

const ProfilePage = lazyPage<Record<string, never>>(() => import('./profile/ProfilePage'))
const SharesPage = lazyPage<Record<string, never>>(() => import('./shares/SharesPage'))
const StoragesPage = lazyPage<Record<string, never>>(() => import('./storages/StoragesPage'))
const StorageFormPage = lazyPage<{ id?: number }>(() => import('./storages/StorageFormPage'))
const UsersPage = lazyPage<Record<string, never>>(() => import('./users/UsersPage'))
const MetasPage = lazyPage<Record<string, never>>(() => import('./metas/MetasPage'))
const SettingsPage = lazyPage<{ group: SettingGroupSlug }>(() => import('./settings/SettingsPage'))
const IndexesPage = lazyPage<Record<string, never>>(() => import('./indexes/IndexesPage'))
const BackupPage = lazyPage<Record<string, never>>(() => import('./backup/BackupPage'))
const AboutPage = lazyPage<Record<string, never>>(() => import('./about/AboutPage'))

const WIDE_PAGES = new Set<ManageRoute['page']>(['shares', 'storages', 'users', 'metas'])

function routeTitle(r: ManageRoute): string {
  switch (r.page) {
    case 'profile': return tm('manage.profile')
    case 'shares': return tm('manage.shares')
    case 'storages': return tm('manage.storages')
    case 'storage-new': return tm('manage.storage_new')
    case 'storage-edit': return tm('manage.storage_edit')
    case 'users': return tm('manage.users')
    case 'metas': return tm('manage.metas')
    case 'settings': return `${tm('manage.settings')} · ${tm(SETTING_KEY[r.group])}`
    case 'indexes': return tm('manage.indexes')
    case 'backup': return tm('manage.backup')
    case 'about': return tm('manage.about')
  }
}

export function prepareManage(): Promise<void> {
  return ensureManageDict()
}

function StubCard(props: { title: string }) {
  return (
    <div class="mg-card">
      <h1 class="mg-title">{props.title}</h1>
      <p class="mg-muted">{tm('manage.coming_soon')}</p>
    </div>
  )
}

export default function ManagePage(props: { sub: string }) {
  const current = createMemo<ManageRoute>(() => parseManageSub(props.sub) ?? { page: 'profile' })
  const isWide = () => WIDE_PAGES.has(current().page)

  let mainEl: HTMLElement | undefined
  let scrollEl: HTMLDivElement | undefined
  onCleanup(setFocusHome(() => mainEl ?? null))
  createEffect(() => {
    void props.sub
    if (scrollEl) scrollEl.scrollTop = 0
  })

  return (
    <div class="mg">
      <Show when={!narrow()}>
        <ManageSide route={current()} sub={props.sub} />
      </Show>
      <section class="mg-main" tabindex="-1" ref={mainEl}>
        <Show when={narrow()}>
          <ManageNavSelect route={current()} sub={props.sub} />
        </Show>
        <Show
          when={isWide()}
          fallback={
            <div class="mg-scroll" ref={scrollEl}>
              <div class="mg-form">
                <Switch fallback={<StubCard title={routeTitle(current())} />}>
                  <Match when={current().page === 'profile'}>
                    <ProfilePage />
                  </Match>
                  <Match when={current().page === 'storage-new'}>
                    <StorageFormPage />
                  </Match>
                  <Match when={current().page === 'storage-edit'}>
                    <StorageFormPage id={(current() as { page: 'storage-edit'; id: number }).id} />
                  </Match>
                  <Match when={current().page === 'settings'}>
                    <SettingsPage group={(current() as { page: 'settings'; group: SettingGroupSlug }).group} />
                  </Match>
                  <Match when={current().page === 'indexes'}>
                    <IndexesPage />
                  </Match>
                  <Match when={current().page === 'backup'}>
                    <BackupPage />
                  </Match>
                  <Match when={current().page === 'about'}>
                    <AboutPage />
                  </Match>
                </Switch>
              </div>
            </div>
          }
        >
          <div class="mg-wide">
            <Switch
              fallback={
                <div class="mg-wide-pad">
                  <StubCard title={routeTitle(current())} />
                </div>
              }
            >
              <Match when={current().page === 'shares'}>
                <SharesPage />
              </Match>
              <Match when={current().page === 'storages'}>
                <StoragesPage />
              </Match>
              <Match when={current().page === 'users'}>
                <UsersPage />
              </Match>
              <Match when={current().page === 'metas'}>
                <MetasPage />
              </Match>
            </Switch>
          </div>
        </Show>
      </section>
    </div>
  )
}

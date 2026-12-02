import { createEffect, Match, onCleanup, onMount, Switch, type JSX } from 'solid-js'
import { t } from '~/i18n'
import { FilePage } from '~/pages/files/FilePage'
import { UploadPanel } from '~/pages/files/upload/UploadPanel'
import { InitPage } from '~/pages/login/InitPage'
import { LoginPage } from '~/pages/login/LoginPage'
import { bootInfo, reboot } from '~/shell/bootstate'
import { lazyPage } from '~/shell/LazyPage'
import { manageRedirect, navItems, transferRedirect } from '~/shell/nav'
import { Relogin } from '~/shell/Relogin'
import { TopBar } from '~/shell/TopBar'
import { UserMenu } from '~/shell/UserMenu'
import { loc, navigate, refOf, route, type RouteName } from '~/state/router'
import { isAdmin, isGuest, me, Perm, permBit, setting } from '~/state/session'
import { startTaskBadge, transferBadge } from '~/state/tasks'
import { Button } from '~/ui/Button'
import { InfoBar } from '~/ui/Feedback'

const OPEN_ROUTES: RouteName[] = ['login', 'init', 'share']
const TransferPage = lazyPage<{ sub: string }>(() => import('~/pages/transfer/TransferPage'))
const SharePage = lazyPage<{ sid: string; path: string }>(() => import('~/pages/share/SharePage'))
const ManagePage = lazyPage<{ sub: string }>(() =>
  import('~/pages/manage/ManagePage').then(async (m) => {
    await m.prepareManage()
    return m
  }),
)

function Shell(props: { active: 'files' | 'transfer' | 'manage' | ''; children: JSX.Element }) {
  return (
    <div class="app-shell">
      <TopBar items={navItems({ guest: isGuest() || !me(), admin: isAdmin(), badge: transferBadge() })} active={props.active}>
        <UserMenu />
      </TopBar>
      <main class="app-main">{props.children}</main>
    </div>
  )
}

export function App() {
  const info = bootInfo
  const needLogin = () => info().meStatus === 'unauthorized' && !me()
  const manageWho = () => ({ guest: isGuest(), admin: isAdmin(), canShare: permBit(Perm.Share) })

  onMount(() => onCleanup(startTaskBadge()))

  createEffect(() => {
    document.title = setting('site_title') || 'OpenList'
  })

  createEffect(() => {
    const name = route().name
    if (info().meStatus === 'error') return
    if (!info().initialized) {
      if (name !== 'init') navigate('/@init', { replace: true })
    } else if (needLogin() && !OPEN_ROUTES.includes(name)) {
      navigate('/@login', { replace: true, query: { redirect: refOf(loc()) } })
    }
  })

  createEffect(() => {
    if (info().meStatus === 'error' || !info().initialized || needLogin()) return
    const r = route()
    if (r.name !== 'transfer' || !me()) return
    const to = transferRedirect(r.params.sub ?? '', { guest: isGuest(), admin: isAdmin() })
    if (to === '/@login') navigate('/@login', { replace: true, query: { redirect: refOf(loc()) } })
    else if (to) navigate(to, { replace: true })
  })

  createEffect(() => {
    if (info().meStatus === 'error' || !info().initialized || needLogin()) return
    const r = route()
    if (r.name !== 'manage' || !me()) return
    const to = manageRedirect(r.params.sub ?? '', manageWho())
    if (to === '/@login') navigate('/@login', { replace: true, query: { redirect: refOf(loc()) } })
    else if (to) navigate(to, { replace: true })
  })

  return (
    <>
      <Switch>
        <Match when={info().meStatus === 'error'}>
          <div class="app-error">
            <h1>{t('app.load_failed')}</h1>
            <InfoBar>{info().error}</InfoBar>
            <Button variant="primary" onClick={() => void reboot()}>
              {t('common.retry')}
            </Button>
          </div>
        </Match>
        <Match when={route().name === 'init'}>
          <InitPage />
        </Match>
        <Match when={!info().initialized || (needLogin() && !OPEN_ROUTES.includes(route().name))}>{null}</Match>
        <Match when={route().name === 'login'}>
          <LoginPage />
        </Match>
        <Match when={route().name === 'files'}>
          <Shell active="files">
            <FilePage />
          </Shell>
        </Match>
        <Match
          when={
            route().name === 'transfer' &&
            (!me() || transferRedirect(route().params.sub ?? '', { guest: isGuest(), admin: isAdmin() }) !== null)
          }
        >
          {null}
        </Match>
        <Match when={route().name === 'transfer'}>
          <Shell active="transfer">
            <TransferPage sub={route().params.sub ?? ''} />
          </Shell>
        </Match>
        <Match
          when={
            route().name === 'manage' &&
            (!me() || manageRedirect(route().params.sub ?? '', manageWho()) !== null)
          }
        >
          {null}
        </Match>
        <Match when={route().name === 'manage'}>
          <Shell active={isAdmin() ? 'manage' : ''}>
            <ManagePage sub={route().params.sub ?? ''} />
          </Shell>
        </Match>
        <Match when={route().name === 'share'}>
          <SharePage sid={route().params.sid ?? ''} path={route().params.path ?? '/'} />
        </Match>
        <Match when={true}>
          <Shell active="files">
            <FilePage />
          </Shell>
        </Match>
      </Switch>
      {/* Outside the routes: uploads keep going, and stay in view, while the user moves around the app. */}
      <UploadPanel />
      <Relogin />
    </>
  )
}

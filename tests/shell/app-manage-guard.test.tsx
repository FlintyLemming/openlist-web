import { cleanup, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '~/api/types'

const mocks = vi.hoisted(() => ({
  me: null as User | null,
  settings: { site_title: 'OpenList' } as Record<string, string>,
  settingsCode: 200,
  taskList: vi.fn(),
  manageRender: vi.fn(),
  prepareManage: vi.fn(),
}))

vi.mock('~/api/auth', async (orig) => ({
  ...(await orig<object>()),
  fetchPublicSettings: vi.fn(async () =>
    mocks.settingsCode === 200
      ? { code: 200, message: 'success', data: mocks.settings }
      : { code: mocks.settingsCode, message: 'err', data: null },
  ),
  fetchInitStatus: vi.fn(async () => ({ code: 200, message: 'success', data: { initialized: true } })),
  fetchMe: vi.fn(async () =>
    mocks.me ? { code: 200, message: 'success', data: mocks.me } : { code: 401, message: 'unauthorized', data: null },
  ),
}))
vi.mock('~/api/task', async (orig) => ({
  ...(await orig<object>()),
  taskList: (...a: unknown[]) => mocks.taskList(...a),
}))
vi.mock('~/pages/files/FilePage', () => ({ FilePage: () => <div data-testid="file-page">files</div> }))
vi.mock('~/pages/files/upload/UploadPanel', () => ({ UploadPanel: () => null }))
vi.mock('~/pages/login/LoginPage', () => ({ LoginPage: () => <div data-testid="login-page">login</div> }))
vi.mock('~/pages/manage/ManagePage', () => ({
  prepareManage: (...a: unknown[]) => mocks.prepareManage(...a),
  default: (p: { sub: string }) => {
    mocks.manageRender(p.sub)
    return <div data-testid="manage-page">manage:{p.sub}</div>
  },
}))

import { App } from '~/App'
import { setLocale } from '~/i18n'
import { setBootInfo } from '~/shell/bootstate'
import { initRouter, loc, route } from '~/state/router'
import { boot, clearToken, me, refreshMe, refreshPublicSettings, setToken, setting, signedOut, token } from '~/state/session'

const ADMIN: User = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false }
const GUEST: User = { id: 2, username: 'guest', base_path: '/', role: 1, permission: 0, disabled: false }
const USER: User = { id: 3, username: 'tester', base_path: '/', role: 0, permission: 0, disabled: false }

async function signInAs(u: User | null) {
  mocks.me = u
  if (u && u.role !== 1) setToken('tok-' + u.username)
  else clearToken()
  setBootInfo(await boot())
}

beforeEach(async () => {
  await setLocale('zh-CN')
  mocks.settings = { site_title: 'OpenList' }
  mocks.settingsCode = 200
  mocks.taskList.mockReset().mockResolvedValue({ code: 200, message: 'success', data: [] })
  mocks.manageRender.mockReset()
  mocks.prepareManage.mockReset().mockResolvedValue(undefined)
  history.replaceState(null, '', '/')
  initRouter('/')
})

afterEach(() => {
  cleanup()
  clearToken()
  vi.restoreAllMocks()
  history.replaceState(null, '', '/')
  initRouter('/')
})

describe('App manage route guard & session helpers', () => {
  it('never mounts ManagePage for a guest and preserves ?sso_id=proof123 in login redirect', async () => {
    // Warm up lazy ManagePage first as admin so chunk is already cached in memory
    await signInAs(ADMIN)
    history.replaceState(null, '', '/@manage')
    initRouter('/')
    const r1 = render(() => <App />)
    await waitFor(() => expect(mocks.manageRender).toHaveBeenCalledWith(''))
    expect(mocks.prepareManage).toHaveBeenCalled()
    r1.unmount()

    mocks.manageRender.mockReset()
    await signInAs(GUEST)
    history.replaceState(null, '', '/@manage?sso_id=proof123')
    initRouter('/')
    render(() => <App />)
    await waitFor(() => expect(route().name).toBe('login'))
    expect(mocks.manageRender).not.toHaveBeenCalled()
    expect(loc().query.get('redirect')).toBe('/@manage?sso_id=proof123')
  })

  it('never mounts ManagePage with sub="users" for a non-admin and redirects to /@manage', async () => {
    await signInAs(USER)
    history.replaceState(null, '', '/@manage/users')
    initRouter('/')
    render(() => <App />)
    await waitFor(() => expect(loc().path).toBe('/@manage'))
    await waitFor(() => expect(mocks.manageRender).toHaveBeenCalledWith(''))
    expect(mocks.manageRender).not.toHaveBeenCalledWith('users')
  })

  it('leaves topbar tabs inactive on /@manage for non-admins and highlights 管理 for admins', async () => {
    await signInAs(USER)
    history.replaceState(null, '', '/@manage')
    initRouter('/')
    const r1 = render(() => <App />)
    await screen.findByTestId('manage-page')
    expect(r1.container.querySelector('.topbar-tab.on')).toBeNull()
    expect(r1.container.querySelector('.topbar-tab[aria-current="page"]')).toBeNull()
    r1.unmount()

    await signInAs(ADMIN)
    history.replaceState(null, '', '/@manage')
    initRouter('/')
    const r2 = render(() => <App />)
    await screen.findByTestId('manage-page')
    const active = r2.container.querySelector('.topbar-tab.on')
    expect(active).not.toBeNull()
    expect(active?.textContent).toContain('管理')
    expect(active?.getAttribute('aria-current')).toBe('page')
  })

  it('falls back to FilePage on unmatched routes instead of blank or coming-soon placeholder', async () => {
    await signInAs(ADMIN)
    history.replaceState(null, '', '/@dev')
    initRouter('/')
    render(() => <App />)
    expect(await screen.findByTestId('file-page')).toBeTruthy()
  })

  it('signedOut({ replace: true, redirect }) clears token and me and replaces history to login', async () => {
    await signInAs(ADMIN)
    history.replaceState(null, '', '/@manage')
    initRouter('/')
    const replaceSpy = vi.spyOn(history, 'replaceState')
    const pushSpy = vi.spyOn(history, 'pushState')

    signedOut({ replace: true, redirect: '/@manage' })

    expect(token()).toBe('')
    expect(me()).toBeNull()
    expect(route().name).toBe('login')
    expect(loc().query.get('redirect')).toBe('/@manage')
    expect(replaceSpy).toHaveBeenCalledWith(null, '', '/@login?redirect=%2F%40manage')
    expect(pushSpy).not.toHaveBeenCalled()
  })

  it('refreshMe and refreshPublicSettings update session signals', async () => {
    await signInAs(USER)
    mocks.me = { ...USER, username: 'tester-renamed' }
    const next = await refreshMe()
    expect(next?.username).toBe('tester-renamed')
    expect(me()?.username).toBe('tester-renamed')

    mocks.settings = { site_title: 'Renamed Site' }
    expect(await refreshPublicSettings()).toBe(true)
    expect(setting('site_title')).toBe('Renamed Site')

    mocks.settingsCode = 500
    expect(await refreshPublicSettings()).toBe(false)
  })
})

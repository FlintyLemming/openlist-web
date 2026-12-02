import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Meta } from '~/api/meta'
import type { Share } from '~/api/share'
import type { Storage } from '~/api/storage'
import type { User } from '~/api/types'
import { Perm } from '~/state/session'

const mocks = vi.hoisted(() => ({
  me: { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false } as User | null,
  shareList: vi.fn(),
  storageList: vi.fn(),
  userList: vi.fn(),
  metaList: vi.fn(),
  sshKeyList: vi.fn(),
  authnCredentials: vi.fn(),
}))

vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => mocks.me,
  isGuest: () => mocks.me?.role === 1,
  isAdmin: () => mocks.me?.role === 2,
  permBit: (p: number) => !!mocks.me && (((mocks.me.permission >> p) & 1) === 1),
  account: () => (mocks.me ? `${mocks.me.id}\n${mocks.me.username}\n${mocks.me.base_path}` : ''),
}))

vi.mock('~/api/share', async (orig) => ({
  ...(await orig<object>()),
  shareList: (...a: unknown[]) => mocks.shareList(...a),
}))
vi.mock('~/api/storage', async (orig) => ({
  ...(await orig<object>()),
  storageList: (...a: unknown[]) => mocks.storageList(...a),
}))
vi.mock('~/api/user', async (orig) => ({
  ...(await orig<object>()),
  userList: (...a: unknown[]) => mocks.userList(...a),
}))
vi.mock('~/api/meta', async (orig) => ({
  ...(await orig<object>()),
  metaList: (...a: unknown[]) => mocks.metaList(...a),
}))
vi.mock('~/api/me', async (orig) => ({
  ...(await orig<object>()),
  sshKeyList: (...a: unknown[]) => mocks.sshKeyList(...a),
  authnCredentials: (...a: unknown[]) => mocks.authnCredentials(...a),
}))

import { setLocale } from '~/i18n'
import { setDirtyGuard } from '~/pages/manage/context'
import { ensureManageDict } from '~/pages/manage/i18n'
import ManagePage from '~/pages/manage/ManagePage'
import MetasPage from '~/pages/manage/metas/MetasPage'
import SharesPage from '~/pages/manage/shares/SharesPage'
import StoragesPage from '~/pages/manage/storages/StoragesPage'
import UsersPage from '~/pages/manage/users/UsersPage'
import { initRouter, loc } from '~/state/router'
import { initViewport } from '~/state/viewport'
import { appSheets, asDevice } from '../../styles/sheets'
import { useNarrow } from '../../viewport'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })

const SAMPLE_SHARE: Share = {
  id: 's-narrow',
  expires: null,
  pwd: 'p1',
  accessed: 1,
  max_accessed: 5,
  disabled: false,
  remark: 'phone check',
  readme: '',
  header: '',
  order_by: '',
  order_direction: '',
  extract_folder: '',
  files: ['/docs/manual.pdf'],
  creator: 'admin',
  creator_role: 2,
}

const SAMPLE_STORAGE: Storage = {
  id: 1,
  mount_path: '/本地存储',
  order: 0,
  driver: 'Local',
  cache_expiration: 30,
  custom_cache_policies: '',
  status: 'work',
  addition: '{}',
  remark: 'disk',
  modified: '2026-12-01T10:30:00Z',
  disabled: false,
  disable_index: false,
  enable_sign: false,
  seed_policy: 'inherit',
  order_by: '',
  order_direction: '',
  extract_folder: '',
  web_proxy: false,
  webdav_policy: '302_redirect',
  proxy_range: false,
  down_proxy_url: '',
  disable_proxy_sign: false,
}

const SAMPLE_USER: User = {
  id: 3,
  username: 'tester',
  base_path: '/本地存储',
  role: 0,
  permission: (1 << Perm.Write) | (1 << Perm.Share),
  disabled: false,
}

const SAMPLE_META: Meta = {
  id: 10,
  path: '/本地存储/加密',
  read_users: [3],
  read_users_sub: true,
  write_users: [],
  write_users_sub: false,
  password: 'pw1',
  p_sub: true,
  write: true,
  w_sub: false,
  hide: '',
  h_sub: false,
  readme: '',
  r_sub: false,
  header: '',
  header_sub: false,
}

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureManageDict('zh-CN')
})

beforeEach(() => {
  mocks.me = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false }
  mocks.shareList.mockReset().mockResolvedValue(ok({ content: [SAMPLE_SHARE], total: 1 }))
  mocks.storageList.mockReset().mockResolvedValue(ok({ content: [SAMPLE_STORAGE], total: 1 }))
  mocks.userList.mockReset().mockResolvedValue(ok({ content: [mocks.me, SAMPLE_USER], total: 2 }))
  mocks.metaList.mockReset().mockResolvedValue(ok({ content: [SAMPLE_META], total: 1 }))
  mocks.sshKeyList.mockReset().mockResolvedValue(ok({ content: [], total: 0 }))
  mocks.authnCredentials.mockReset().mockResolvedValue(ok([]))
  setDirtyGuard(null)
  useNarrow(true)
  history.replaceState(null, '', '/@manage')
  initRouter('/')
})

afterEach(() => {
  cleanup()
  document.head.querySelectorAll('style[data-narrow-test]').forEach((el) => el.remove())
  setDirtyGuard(null)
  initViewport(undefined)
  history.replaceState(null, '', '/')
  initRouter('/')
})

describe('ManagePage narrow-screen navigation', () => {
  it('hides .mg-side, renders .mg-nav-mobile combobox with all admin routes including 9 setting sub-items, and navigates on change', async () => {
    const { container } = render(() => <ManagePage sub="" />)
    expect(container.querySelector('.mg-side')).toBeNull()
    expect(container.querySelector('.mg-nav-mobile')).not.toBeNull()

    const select = screen.getByRole('combobox', { name: '管理导航' }) as HTMLSelectElement
    const opts = [...select.options].map((o) => [o.value, o.text])
    expect(opts).toEqual([
      ['/@manage', '个人资料'],
      ['/@manage/shares', '我的分享'],
      ['/@manage/storages', '存储'],
      ['/@manage/users', '用户'],
      ['/@manage/metas', '元信息'],
      ['/@manage/settings/site', '设置 · 站点'],
      ['/@manage/settings/style', '设置 · 样式'],
      ['/@manage/settings/preview', '设置 · 预览'],
      ['/@manage/settings/global', '设置 · 全局'],
      ['/@manage/settings/sso', '设置 · 单点登录'],
      ['/@manage/settings/ldap', '设置 · LDAP'],
      ['/@manage/settings/s3', '设置 · S3'],
      ['/@manage/settings/ftp', '设置 · FTP / SFTP'],
      ['/@manage/settings/traffic', '设置 · 流量与并发'],
      ['/@manage/indexes', '搜索索引'],
      ['/@manage/backup', '备份与恢复'],
      ['/@manage/about', '关于'],
    ])

    fireEvent.change(select, { target: { value: '/@manage/settings/s3' } })
    await waitFor(() => expect(loc().path).toBe('/@manage/settings/s3'))

    fireEvent.change(select, { target: { value: '/@manage/storages' } })
    await waitFor(() => expect(loc().path).toBe('/@manage/storages'))
  })

  it('limits combobox routes for non-admins by Perm.Share', async () => {
    mocks.me = { id: 3, username: 'tester', base_path: '/', role: 0, permission: 0, disabled: false }
    const r1 = render(() => <ManagePage sub="" />)
    expect(r1.container.querySelector('.mg-side')).toBeNull()
    let select = screen.getByRole('combobox', { name: '管理导航' }) as HTMLSelectElement
    expect([...select.options].map((o) => [o.value, o.text])).toEqual([
      ['/@manage', '个人资料'],
      ['/@manage/about', '关于'],
    ])
    fireEvent.change(select, { target: { value: '/@manage/about' } })
    await waitFor(() => expect(loc().path).toBe('/@manage/about'))
    r1.unmount()

    mocks.me = { id: 4, username: 'sharer', base_path: '/', role: 0, permission: 1 << Perm.Share, disabled: false }
    history.replaceState(null, '', '/@manage')
    initRouter('/')
    const r2 = render(() => <ManagePage sub="" />)
    select = screen.getByRole('combobox', { name: '管理导航' }) as HTMLSelectElement
    expect([...select.options].map((o) => [o.value, o.text])).toEqual([
      ['/@manage', '个人资料'],
      ['/@manage/shares', '我的分享'],
      ['/@manage/about', '关于'],
    ])
    fireEvent.change(select, { target: { value: '/@manage/shares' } })
    await waitFor(() => expect(loc().path).toBe('/@manage/shares'))
    r2.unmount()
  })

  it('adds dynamic storage sub-page option on storage-new and storage-edit so selecting Storages returns to list', async () => {
    history.replaceState(null, '', '/@manage/storages/new')
    initRouter('/')
    const rNew = render(() => <ManagePage sub="storages/new" />)
    let select = screen.getByRole('combobox', { name: '管理导航' }) as HTMLSelectElement
    expect(select.value).toBe('/@manage/storages/new')
    expect([...select.options].some((o) => o.value === '/@manage/storages/new' && o.text === '存储 · 添加存储')).toBe(true)
    fireEvent.change(select, { target: { value: '/@manage/storages' } })
    await waitFor(() => expect(loc().path).toBe('/@manage/storages'))
    rNew.unmount()

    history.replaceState(null, '', '/@manage/storages/7')
    initRouter('/')
    const rEdit = render(() => <ManagePage sub="storages/7" />)
    select = screen.getByRole('combobox', { name: '管理导航' }) as HTMLSelectElement
    expect(select.value).toBe('/@manage/storages/7')
    expect([...select.options].some((o) => o.value === '/@manage/storages/7' && o.text === '存储 · 编辑存储')).toBe(true)
    fireEvent.change(select, { target: { value: '/@manage/storages' } })
    await waitFor(() => expect(loc().path).toBe('/@manage/storages'))
    rEdit.unmount()
  })
})

describe('Manage table pages on narrow screens', () => {
  function mountPhoneCss() {
    const style = document.createElement('style')
    style.setAttribute('data-narrow-test', '')
    style.textContent = asDevice(appSheets().join('\n'), { width: 375, hover: 'none', pointer: 'coarse' })
    document.head.append(style)
  }

  const cases = [
    { name: 'SharesPage', renderPage: () => <SharesPage />, waitText: 's-narrow', expectAction: '复制链接' },
    { name: 'StoragesPage', renderPage: () => <StoragesPage />, waitText: '/本地存储', expectAction: '编辑' },
    { name: 'UsersPage', renderPage: () => <UsersPage />, waitText: 'tester', expectAction: 'SSH 公钥' },
    { name: 'MetasPage', renderPage: () => <MetasPage />, waitText: '/本地存储/加密', expectAction: '编辑' },
  ] as const

  for (const c of cases) {
    it(`${c.name} wraps table in scrollable .mg-table-wrap with compact, unclipped actions`, async () => {
      mountPhoneCss()
      const { container } = render(c.renderPage)
      await screen.findByText(c.waitText)

      const wrap = container.querySelector('.mg-table-wrap') as HTMLElement | null
      expect(wrap, `${c.name} must render .mg-table-wrap`).not.toBeNull()
      expect(getComputedStyle(wrap!).overflowX).toBe('auto')

      const table = wrap!.querySelector('table.mg-table')
      expect(table, `${c.name} must render table.mg-table inside .mg-table-wrap`).not.toBeNull()
      expect(table!.querySelectorAll('thead th').length).toBeGreaterThanOrEqual(5)
      expect(getComputedStyle(table!.querySelector('thead')!).display).toBe('none')

      const dataCells = [...table!.querySelectorAll('tbody tr:first-child td:not(.mg-act-cell)')]
      expect(dataCells.length).toBeGreaterThanOrEqual(4)
      for (const td of dataCells) {
        expect(td.getAttribute('data-label'), `${c.name} td must have data-label`).toBeTruthy()
      }

      const actionBtn = within(table! as HTMLElement).getAllByRole('button', { name: c.expectAction })[0]!
      const actGroup = actionBtn.closest('.mg-sh-acts') as HTMLElement | null
      expect(actGroup, `${c.name} row actions use compact .mg-sh-acts`).not.toBeNull()
      expect(getComputedStyle(actGroup!).flexWrap).toBe('wrap')

      const actCell = actionBtn.closest('td') as HTMLElement | null
      expect(actCell).not.toBeNull()
      expect(getComputedStyle(actCell!).overflow).toBe('visible')
      expect(getComputedStyle(actCell!).maxWidth).toBe('none')
    })
  }
})

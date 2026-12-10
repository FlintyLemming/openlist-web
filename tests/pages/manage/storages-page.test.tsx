import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Storage } from '~/api/storage'
import type { User } from '~/api/types'

const api = vi.hoisted(() => ({
  storageList: vi.fn(),
  storageEnable: vi.fn(),
  storageDisable: vi.fn(),
  storageDelete: vi.fn(),
  storageLoadAll: vi.fn(),
}))

const hooks = vi.hoisted(() => ({
  invalidateTree: vi.fn(),
  resetTree: vi.fn(),
  invalidateRootIcons: vi.fn(),
}))

const who = vi.hoisted(() => ({
  me: { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false } as User | null,
  acc: '1\nadmin\n/',
}))

vi.mock('~/api/storage', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('~/state/files', async (orig) => {
  const m = await orig<typeof import('~/state/files')>()
  return { ...m, dir: { ...m.dir, invalidateTree: hooks.invalidateTree } }
})
vi.mock('~/ui/FolderTree', async (orig) => ({ ...(await orig<object>()), resetTree: hooks.resetTree }))
vi.mock('~/pages/files/rootIcons', async (orig) => ({ ...(await orig<object>()), invalidateRootIcons: hooks.invalidateRootIcons }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => who.me,
  isAdmin: () => who.me?.role === 2,
  account: () => who.acc,
}))

import { setLocale } from '~/i18n'
import { formatDate, formatSize } from '~/lib/format'
import { ensureManageDict } from '~/pages/manage/i18n'
import StoragesPage from '~/pages/manage/storages/StoragesPage'
import { initRouter, loc } from '~/state/router'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })

const makeStorage = (over: Partial<Storage>): Storage => ({
  id: 1,
  mount_path: '/本地存储',
  order: 0,
  driver: 'Local',
  cache_expiration: 30,
  custom_cache_policies: '',
  status: 'work',
  addition: '{}',
  remark: '',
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
  ...over,
})

const LONG_ERR = 'failed init storage: stat /mnt/missing-disk: no such file or directory'

const FIXTURE: Storage[] = [
  makeStorage({ id: 1, mount_path: '/本地存储', driver: 'Local', status: 'work', order: 1, remark: '默认盘', modified: '2026-12-01T10:30:00Z' }),
  makeStorage({ id: 2, mount_path: '/云盘', driver: 'AliyundriveOpen', status: 'disabled', disabled: true, order: 2, remark: '备用', modified: '2026-12-01T11:45:00Z' }),
  makeStorage({ id: 3, mount_path: '/坏盘', driver: 'Local', status: LONG_ERR, disabled: false, order: 3, remark: '', modified: '2026-12-01T12:00:00Z' }),
]

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureManageDict('zh-CN')
})

beforeEach(() => {
  api.storageList.mockReset().mockResolvedValue(ok({ content: FIXTURE, total: FIXTURE.length }))
  api.storageEnable.mockReset().mockResolvedValue(ok(null))
  api.storageDisable.mockReset().mockResolvedValue(ok(null))
  api.storageDelete.mockReset().mockResolvedValue(ok(null))
  api.storageLoadAll.mockReset().mockResolvedValue(ok(null))
  hooks.invalidateTree.mockReset()
  hooks.resetTree.mockReset()
  hooks.invalidateRootIcons.mockReset()
  history.replaceState(null, '', '/@manage/storages')
  initRouter('/')
})

afterEach(async () => {
  cleanup()
  document.querySelectorAll('.scrim').forEach((el) => el.parentElement?.remove())
  await setLocale('zh-CN')
  history.replaceState(null, '', '/')
  initRouter('/')
})

describe('StoragesPage', () => {
  it('renders mount path, localized driver name, work/disabled/error status, order, remark, modified time, and updates live on locale switch', async () => {
    render(() => <StoragesPage />)
    await screen.findByText('/本地存储')

    const rows = screen.getAllByRole('row').slice(1)
    expect(rows).toHaveLength(3)

    // Row 1: work -> green solid dot + 正常, localized zh-CN driver name
    const r1 = rows[0]!
    expect(within(r1).getByText('/本地存储')).toBeTruthy()
    expect(within(r1).getByText('本地存储')).toBeTruthy()
    expect(within(r1).getByText('正常')).toBeTruthy()
    expect(within(r1).getByText('默认盘')).toBeTruthy()
    expect(within(r1).getByText(formatDate('2026-12-01T10:30:00Z'))).toBeTruthy()
    const dot1 = r1.querySelector('.dot')!
    expect(dot1).not.toBeNull()
    expect(dot1.classList.contains('off')).toBe(false)
    expect(dot1.classList.contains('hollow')).toBe(false)

    // Row 2: disabled -> hollow dot + 已停用, localized zh-CN driver name
    const r2 = rows[1]!
    expect(within(r2).getByText('/云盘')).toBeTruthy()
    expect(within(r2).getByText('阿里云盘 Open')).toBeTruthy()
    expect(within(r2).getByText('已停用')).toBeTruthy()
    const dot2 = r2.querySelector('.dot')!
    expect(dot2).not.toBeNull()
    expect(dot2.classList.contains('hollow')).toBe(true)

    // Row 3: error -> single-line error text with title equal to full raw error
    const r3 = rows[2]!
    const errEl = within(r3).getByText(LONG_ERR)
    expect(errEl.getAttribute('title')).toBe(LONG_ERR)

    // Live switch to English immediately updates rendered driver names
    await setLocale('en')
    await waitFor(() => {
      expect(within(r1).getByText('Local')).toBeTruthy()
      expect(within(r2).getByText('AliyundriveOpen')).toBeTruthy()
    })

    // Switch back to zh-CN
    await setLocale('zh-CN')
    await waitFor(() => {
      expect(within(r1).getByText('本地存储')).toBeTruthy()
      expect(within(r2).getByText('阿里云盘 Open')).toBeTruthy()
    })
  })

  it('shows no space column when the server sends no storage details (hidden in manage page)', async () => {
    render(() => <StoragesPage />)
    await screen.findByText('/本地存储')
    expect(screen.queryByRole('columnheader', { name: '空间' })).toBeNull()
    expect(document.querySelector('.mg-space')).toBeNull()
  })

  it('shows free space and a usage bar per storage when details are returned, red when nearly full', async () => {
    const GiB = 1024 ** 3
    const size = (n: number) => formatSize(n).replace(' ', '\u00a0')
    api.storageList.mockResolvedValueOnce(
      ok({
        content: [
          makeStorage({ id: 1, mount_path: '/本地存储', mount_details: { total_space: 100 * GiB, used_space: 40 * GiB, free_space: 60 * GiB } }),
          makeStorage({ id: 2, mount_path: '/快满了', mount_details: { total_space: 100 * GiB, used_space: 95 * GiB, free_space: 5 * GiB } }),
          makeStorage({ id: 3, mount_path: '/不支持', driver: 'Alias' }),
        ],
        total: 3,
      }),
    )
    render(() => <StoragesPage />)
    await screen.findByText('/本地存储')
    expect(screen.getByRole('columnheader', { name: '空间' })).toBeTruthy()

    const rows = screen.getAllByRole('row').slice(1)
    const s1 = rows[0]!.querySelector('.mg-space')!
    expect(s1.textContent).toBe(`可用 ${size(60 * GiB)} / 共 ${size(100 * GiB)}`)
    expect(s1.getAttribute('title')).toBe('已用 40%')
    expect((s1.querySelector('.meter i') as HTMLElement).style.width).toBe('40%')
    expect(s1.querySelector('.meter')!.classList.contains('full')).toBe(false)

    const s2 = rows[1]!.querySelector('.mg-space')!
    expect(s2.querySelector('.meter')!.classList.contains('full')).toBe(true)

    // A driver without capacity keeps the cell, with a dash.
    expect(rows[2]!.querySelector('.mg-space')).toBeNull()
    expect(rows[2]!.querySelector('td[data-label="空间"]')!.textContent).toBe('—')

    await setLocale('en')
    await ensureManageDict('en')
    await waitFor(() => expect(s1.textContent).toBe(`${size(60 * GiB)} free of ${size(100 * GiB)}`))
  })

  it('falls back cleanly for unknown driver names in the table', async () => {
    api.storageList.mockResolvedValueOnce(
      ok({ content: [makeStorage({ id: 99, mount_path: '/custom', driver: 'CustomCloud' })], total: 1 }),
    )
    render(() => <StoragesPage />)
    await screen.findByText('/custom')
    expect(screen.getByText('CustomCloud')).toBeTruthy()
  })

  it('still renders error summary when a storage is disabled and has a non-work status error', async () => {
    api.storageList.mockResolvedValueOnce(
      ok({
        content: [
          makeStorage({ id: 4, mount_path: '/停用异常盘', driver: 'Local', disabled: true, status: 'token expired' }),
        ],
        total: 1,
      }),
    )
    render(() => <StoragesPage />)
    await screen.findByText('/停用异常盘')
    const row = screen.getAllByRole('row')[1]!
    expect(within(row).getByText('已停用')).toBeTruthy()
    const errEl = within(row).getByText('token expired')
    expect(errEl.getAttribute('title')).toBe('token expired')
  })

  it('navigates to /@manage/storages/new on Add Storage and /@manage/storages/{id} on Edit', async () => {
    render(() => <StoragesPage />)
    await screen.findByText('/本地存储')

    fireEvent.click(screen.getByRole('button', { name: '添加存储' }))
    expect(loc().path).toBe('/@manage/storages/new')

    const rows = screen.getAllByRole('row').slice(1)
    fireEvent.click(within(rows[1]!).getByRole('button', { name: '编辑' }))
    expect(loc().path).toBe('/@manage/storages/2')
  })

  it('calls disable, enable, delete (with danger confirm), and loadAll while invalidating tree and root icons', async () => {
    render(() => <StoragesPage />)
    await screen.findByText('/本地存储')

    const rows = screen.getAllByRole('row').slice(1)

    // Disable row 1
    fireEvent.click(within(rows[0]!).getByRole('button', { name: '停用' }))
    await waitFor(() => expect(api.storageDisable).toHaveBeenCalledWith(1))
    expect(hooks.invalidateTree).toHaveBeenCalledWith('/')
    expect(hooks.resetTree).toHaveBeenCalledWith('/')
    expect(hooks.invalidateRootIcons).toHaveBeenCalledTimes(1)

    // Enable row 2
    hooks.invalidateTree.mockClear()
    hooks.resetTree.mockClear()
    hooks.invalidateRootIcons.mockClear()
    fireEvent.click(within(rows[1]!).getByRole('button', { name: '启用' }))
    await waitFor(() => expect(api.storageEnable).toHaveBeenCalledWith(2))
    expect(hooks.invalidateTree).toHaveBeenCalledWith('/')
    expect(hooks.resetTree).toHaveBeenCalledWith('/')
    expect(hooks.invalidateRootIcons).toHaveBeenCalledTimes(1)

    // Delete row 3 -> danger confirm dialog
    hooks.invalidateTree.mockClear()
    hooks.resetTree.mockClear()
    hooks.invalidateRootIcons.mockClear()
    fireEvent.click(within(rows[2]!).getByRole('button', { name: '删除' }))
    const dlg = await screen.findByRole('dialog')
    const okBtn = within(dlg).getByRole('button', { name: '删除' })
    expect(okBtn.classList.contains('danger')).toBe(true)
    fireEvent.click(okBtn)
    await waitFor(() => expect(api.storageDelete).toHaveBeenCalledWith(3))
    expect(hooks.invalidateTree).toHaveBeenCalledWith('/')
    expect(hooks.resetTree).toHaveBeenCalledWith('/')
    expect(hooks.invalidateRootIcons).toHaveBeenCalledTimes(1)

    // Reload all
    hooks.invalidateTree.mockClear()
    hooks.resetTree.mockClear()
    hooks.invalidateRootIcons.mockClear()
    fireEvent.click(screen.getByRole('button', { name: '重新加载全部' }))
    await waitFor(() => expect(api.storageLoadAll).toHaveBeenCalledTimes(1))
    expect(hooks.invalidateTree).toHaveBeenCalledWith('/')
    expect(hooks.resetTree).toHaveBeenCalledWith('/')
    expect(hooks.invalidateRootIcons).toHaveBeenCalledTimes(1)
  })

  it('does not delete when confirm dialog is canceled and surfaces load errors via alert', async () => {
    render(() => <StoragesPage />)
    await screen.findByText('/本地存储')

    const rows = screen.getAllByRole('row').slice(1)
    fireEvent.click(within(rows[0]!).getByRole('button', { name: '删除' }))
    const dlg = await screen.findByRole('dialog')
    fireEvent.click(within(dlg).getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.storageDelete).not.toHaveBeenCalled()

    cleanup()
    api.storageList.mockResolvedValueOnce({ code: 500, message: 'db offline', data: null })
    render(() => <StoragesPage />)
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('db offline')
  })
})

import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DriverInfo, Storage } from '~/api/storage'
import type { User } from '~/api/types'

const api = vi.hoisted(() => ({
  driverNames: vi.fn(),
  driverInfo: vi.fn(),
  storageGet: vi.fn(),
  storageCreate: vi.fn(),
  storageUpdate: vi.fn(),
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
import { ensureManageDict } from '~/pages/manage/i18n'
import StorageFormPage from '~/pages/manage/storages/StorageFormPage'
import { initRouter, loc, navigate } from '~/state/router'
import { resetAccount } from '~/state/session'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })

const LOCAL_INFO: DriverInfo = {
  common: [
    { name: 'mount_path', type: 'string', default: '', options: '', required: true, help: '' },
    { name: 'order', type: 'number', default: '0', options: '', required: false, help: '' },
    { name: 'cache_expiration', type: 'number', default: '30', options: '', required: true, help: '' },
    { name: 'webdav_policy', type: 'select', default: 'native_proxy', options: 'use_proxy_url,native_proxy', required: true, help: '' },
    { name: 'disable_index', type: 'bool', default: 'false', required: true, options: '', help: '' },
  ],
  additional: [
    { name: 'root_folder_path', type: 'string', default: '/', options: '', required: true, help: '' },
    { name: 'password', type: 'string', default: '', options: '', required: false, help: 'secret hint' },
    { name: 'thumbnail', type: 'bool', default: 'false', options: '', required: true, help: 'enable thumbnail' },
  ],
  config: {
    name: 'Local',
    local_sort: true,
    only_proxy: true,
    no_cache: false,
    no_upload: false,
    need_ms: false,
    default_root: '/',
    alert: 'warning|Check disk permissions before mounting',
    only_indices: false,
    prefer_proxy: false,
  },
}

const makeStorage = (over: Partial<Storage> = {}): Storage => ({
  id: 3,
  mount_path: '/本地存储',
  order: 1,
  driver: 'Local',
  cache_expiration: 30,
  custom_cache_policies: '',
  status: 'work',
  addition: JSON.stringify({ root_folder_path: '/data', password: 'pw', thumbnail: false, keep_unknown: 'yes' }),
  remark: '',
  modified: '2026-12-01T00:00:00Z',
  disabled: false,
  disable_index: false,
  enable_sign: false,
  seed_policy: 'inherit',
  order_by: '',
  order_direction: '',
  extract_folder: '',
  web_proxy: false,
  webdav_policy: 'native_proxy',
  proxy_range: false,
  down_proxy_url: '',
  disable_proxy_sign: false,
  ...over,
})

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureManageDict('zh-CN')
})

beforeEach(() => {
  api.driverNames.mockReset().mockResolvedValue(ok(['S3', 'Mega_nz', 'Local']))
  api.driverInfo.mockReset().mockResolvedValue(ok(LOCAL_INFO))
  api.storageGet.mockReset().mockResolvedValue(ok(makeStorage()))
  api.storageCreate.mockReset().mockResolvedValue(ok({ id: 5 }))
  api.storageUpdate.mockReset().mockResolvedValue(ok(null))
  hooks.invalidateTree.mockReset()
  hooks.resetTree.mockReset()
  hooks.invalidateRootIcons.mockReset()
  who.acc = '1\nadmin\n/'
  resetAccount()
  history.replaceState(null, '', '/@manage/storages/new')
  initRouter('/')
})

afterEach(() => {
  cleanup()
  resetAccount()
  history.replaceState(null, '', '/')
  initRouter('/')
})

describe('StorageFormPage', () => {
  it('loads drivers sorted alphabetically, filters by key or English display name, renders alert, localized common fields, English additional fields, and password toggle', async () => {
    render(() => <StorageFormPage />)

    // Alphabetical order: Local, Mega_nz (Mega nz), S3
    const options = await screen.findAllByRole('option')
    expect(options.map((o) => o.dataset.driver)).toEqual(['Local', 'Mega_nz', 'S3'])

    // Filter by English display name ("Mega nz")
    const search = screen.getByRole('textbox', { name: '选择驱动' })
    fireEvent.input(search, { target: { value: 'Mega nz' } })
    expect(screen.getAllByRole('option').map((o) => o.dataset.driver)).toEqual(['Mega_nz'])

    // Filter by key ("local") and select Local
    fireEvent.input(search, { target: { value: 'local' } })
    fireEvent.click(screen.getByRole('option', { name: /Local/ }))

    await waitFor(() => expect(api.driverInfo).toHaveBeenCalledWith('Local'))

    // Config alert banner
    expect(await screen.findByText('Check disk permissions before mounting')).toBeTruthy()

    // Localized common fields in zh-CN
    expect(screen.getByLabelText(/挂载路径/)).toBeTruthy()
    expect(screen.getByLabelText(/排序号/)).toBeTruthy()
    expect(screen.getByLabelText(/缓存过期时间/)).toBeTruthy()

    // Additional fields keep English labels even in zh-CN
    const rootInput = screen.getByLabelText(/Root folder path/)
    expect(rootInput).toBeTruthy()
    // Required indicator '*' shown on required labels
    expect(rootInput.closest('.mg-field')?.textContent).toContain('*')

    // Password field renders type="password" with eye toggle
    const pwdInput = screen.getByLabelText(/Password/) as HTMLInputElement
    expect(pwdInput.type).toBe('password')
    fireEvent.click(screen.getByRole('button', { name: '显示' }))
    expect(pwdInput.type).toBe('text')
    fireEvent.click(screen.getByRole('button', { name: '隐藏' }))
    expect(pwdInput.type).toBe('password')
  })

  it('handles half-failed create (code 500 with data.id) by replacing URL to edit and showing error banner across both views', async () => {
    const errMsg = 'failed init storage: no such dir'
    api.storageCreate.mockResolvedValueOnce({ code: 500, message: errMsg, data: { id: 9 } })

    const r1 = render(() => <StorageFormPage />)
    fireEvent.click(await screen.findByRole('option', { name: /Local/ }))
    const mountInput = await screen.findByLabelText(/挂载路径/)
    fireEvent.input(mountInput, { target: { value: '/bad' } })

    fireEvent.click(screen.getByRole('button', { name: '添加' }))

    await waitFor(() => expect(api.storageCreate).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(loc().path).toBe('/@manage/storages/9'))
    // Isolated create view shows alert immediately
    expect(screen.getByRole('alert').textContent).toContain(errMsg)
    r1.unmount()

    // Edit view for id=9 consumes the pending create error banner even if backend status is blank
    api.storageGet.mockResolvedValueOnce(ok(makeStorage({ id: 9, mount_path: '/bad', status: '' })))
    render(() => <StorageFormPage id={9} />)
    await waitFor(() => expect(api.storageGet).toHaveBeenCalledWith(9))
    expect((await screen.findByRole('alert')).textContent).toContain(errMsg)
  })

  it('edit mode locks driver, displays non-work status banner, keeps edit page on update error, and invalidates tree + rootIcons on update success', async () => {
    history.replaceState(null, '', '/@manage/storages/3')
    initRouter('/')
    api.storageGet.mockResolvedValueOnce(
      ok(makeStorage({ id: 3, status: 'failed init: access denied' })),
    )

    render(() => <StorageFormPage id={3} />)

    await waitFor(() => expect(api.storageGet).toHaveBeenCalledWith(3))
    await waitFor(() => expect(api.driverInfo).toHaveBeenCalledWith('Local'))

    // Driver is locked (disabled input)
    const driverInput = screen.getByLabelText(/驱动/) as HTMLInputElement
    expect(driverInput.disabled).toBe(true)

    // Non-work status shown in top alert banner
    expect((await screen.findByRole('alert')).textContent).toContain('failed init: access denied')

    // Update failure: shows alert and stays on /@manage/storages/3
    api.storageUpdate.mockResolvedValueOnce({ code: 500, message: 'still broken', data: null })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(api.storageUpdate).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('alert').textContent).toContain('still broken')
    expect(loc().path).toBe('/@manage/storages/3')
    // Unknown addition keys must have been preserved on submit
    const sent = api.storageUpdate.mock.calls[0]![0] as Storage
    expect(JSON.parse(sent.addition).keep_unknown).toBe('yes')

    // Update success: invalidates tree, resets tree, invalidates rootIcons, returns to /@manage/storages
    api.storageUpdate.mockResolvedValueOnce(ok(null))
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(api.storageUpdate).toHaveBeenCalledTimes(2))
    expect(hooks.invalidateTree).toHaveBeenCalledWith('/')
    expect(hooks.resetTree).toHaveBeenCalledWith('/')
    expect(hooks.invalidateRootIcons).toHaveBeenCalledTimes(1)
    expect(loc().path).toBe('/@manage/storages')
  })

  it('supports keyboard selection in DriverPicker, blocks invalid submit, and drops pendingCreateError on resetAccount()', async () => {
    const r = render(() => <StorageFormPage />)
    await screen.findAllByRole('option')

    // ArrowDown + Enter selects second sorted driver (Mega_nz), then switch to Local via Enter
    const search = screen.getByRole('textbox', { name: '选择驱动' })
    fireEvent.input(search, { target: { value: 'local' } })
    fireEvent.keyDown(search, { key: 'Enter' })
    await waitFor(() => expect(api.driverInfo).toHaveBeenCalledWith('Local'))

    // Submitting with empty mount_path blocks API call and renders validation alert
    fireEvent.click(screen.getByRole('button', { name: '添加' }))
    expect(api.storageCreate).not.toHaveBeenCalled()
    expect(screen.getByText('此项不能为空')).toBeTruthy()

    // Half-failed create error must be dropped after resetAccount()
    api.storageCreate.mockResolvedValueOnce({ code: 500, message: 'secret leak', data: { id: 12 } })
    fireEvent.input(screen.getByLabelText(/挂载路径/), { target: { value: '/x' } })
    fireEvent.click(screen.getByRole('button', { name: '添加' }))
    await waitFor(() => expect(loc().path).toBe('/@manage/storages/12'))
    r.unmount()

    resetAccount()
    api.storageGet.mockResolvedValueOnce(ok(makeStorage({ id: 12, status: 'work' })))
    render(() => <StorageFormPage id={12} />)
    await waitFor(() => expect(api.storageGet).toHaveBeenCalledWith(12))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('skips navigate after unmount while storageUpdate or storageCreate is pending while still running afterMutation on 200', async () => {
    let resolveUpdate!: (v: ReturnType<typeof ok<null>>) => void
    api.storageUpdate.mockImplementationOnce(() => new Promise((res) => { resolveUpdate = res }))
    history.replaceState(null, '', '/@manage/storages/3')
    initRouter('/')
    const r1 = render(() => <StorageFormPage id={3} />)
    await waitFor(() => expect(api.driverInfo).toHaveBeenCalledWith('Local'))
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    r1.unmount()
    navigate('/@manage/users')
    resolveUpdate(ok(null))
    for (let i = 0; i < 6; i++) await Promise.resolve()
    expect(hooks.invalidateTree).toHaveBeenCalledWith('/')
    expect(hooks.resetTree).toHaveBeenCalledWith('/')
    expect(hooks.invalidateRootIcons).toHaveBeenCalledTimes(1)
    expect(loc().path).toBe('/@manage/users')

    let resolveCreate!: (v: { code: number; message: string; data: { id: number } }) => void
    api.storageCreate.mockImplementationOnce(() => new Promise((res) => { resolveCreate = res }))
    const r2 = render(() => <StorageFormPage />)
    fireEvent.click(await screen.findByRole('option', { name: /Local/ }))
    fireEvent.input(await screen.findByLabelText(/挂载路径/), { target: { value: '/slow' } })
    fireEvent.click(screen.getByRole('button', { name: '添加' }))
    r2.unmount()
    navigate('/@manage/about')
    resolveCreate({ code: 500, message: 'slow fail', data: { id: 15 } })
    for (let i = 0; i < 6; i++) await Promise.resolve()
    expect(loc().path).toBe('/@manage/about')
  })
})

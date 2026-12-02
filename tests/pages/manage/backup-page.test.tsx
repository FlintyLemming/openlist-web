import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SettingItem } from '~/api/admin'
import type { Meta } from '~/api/meta'
import type { Share } from '~/api/share'
import type { Storage } from '~/api/storage'
import type { User } from '~/api/types'
import { setLocale } from '~/i18n'
import { encryptBackupValue } from '~/lib/backup-crypto'
import { ensureManageDict } from '~/pages/manage/i18n'

const mocks = vi.hoisted(() => ({
  settingList: vi.fn(), settingSave: vi.fn(),
  userList: vi.fn(), userCreate: vi.fn(), userUpdate: vi.fn(),
  storageList: vi.fn(), storageCreate: vi.fn(), storageUpdate: vi.fn(),
  metaList: vi.fn(), metaCreate: vi.fn(), metaUpdate: vi.fn(),
  shareList: vi.fn(), shareCreate: vi.fn(), shareUpdate: vi.fn(),
  refreshPublicSettings: vi.fn(), invalidateTree: vi.fn(), resetTree: vi.fn(), invalidateRootIcons: vi.fn(),
  toastSuccess: vi.fn(), toastError: vi.fn(),
}))

vi.mock('~/api/admin', async (o) => ({ ...(await o<object>()), settingList: (...a: unknown[]) => mocks.settingList(...a), settingSave: (...a: unknown[]) => mocks.settingSave(...a) }))
vi.mock('~/api/user', async (o) => ({ ...(await o<object>()), userList: (...a: unknown[]) => mocks.userList(...a), userCreate: (...a: unknown[]) => mocks.userCreate(...a), userUpdate: (...a: unknown[]) => mocks.userUpdate(...a) }))
vi.mock('~/api/storage', async (o) => ({ ...(await o<object>()), storageList: (...a: unknown[]) => mocks.storageList(...a), storageCreate: (...a: unknown[]) => mocks.storageCreate(...a), storageUpdate: (...a: unknown[]) => mocks.storageUpdate(...a) }))
vi.mock('~/api/meta', async (o) => ({ ...(await o<object>()), metaList: (...a: unknown[]) => mocks.metaList(...a), metaCreate: (...a: unknown[]) => mocks.metaCreate(...a), metaUpdate: (...a: unknown[]) => mocks.metaUpdate(...a) }))
vi.mock('~/api/share', async (o) => ({ ...(await o<object>()), shareList: (...a: unknown[]) => mocks.shareList(...a), shareCreate: (...a: unknown[]) => mocks.shareCreate(...a), shareUpdate: (...a: unknown[]) => mocks.shareUpdate(...a) }))
vi.mock('~/state/session', async (o) => ({
  ...(await o<object>()),
  me: () => ({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false }),
  account: () => '1\nadmin\n/',
  refreshPublicSettings: (...a: unknown[]) => mocks.refreshPublicSettings(...a),
}))
vi.mock('~/state/files', async (o) => {
  const actual = await o<typeof import('~/state/files')>()
  return { ...actual, dir: { ...actual.dir, invalidateTree: (...a: unknown[]) => mocks.invalidateTree(...a) } }
})
vi.mock('~/ui/FolderTree', () => ({ resetTree: (...a: unknown[]) => mocks.resetTree(...a) }))
vi.mock('~/pages/files/rootIcons', () => ({ invalidateRootIcons: (...a: unknown[]) => mocks.invalidateRootIcons(...a) }))
vi.mock('~/ui/Toast', () => ({ toast: { success: (...a: unknown[]) => mocks.toastSuccess(...a), error: (...a: unknown[]) => mocks.toastError(...a) } }))

import BackupPage from '~/pages/manage/backup/BackupPage'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const seedSetting: SettingItem = { key: 'site_title', value: 'OpenList', help: '', type: 'string', options: '', group: 1, flag: 0, index: 0 }
const seedAdmin: User = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false }
const seedAlice: User = { id: 2, username: 'alice', base_path: '/a', role: 0, permission: 248, disabled: false }
const seedStorage: Storage = {
  id: 1, mount_path: '/local', order: 0, driver: 'Local', cache_expiration: 30, custom_cache_policies: '',
  status: 'work', addition: '{}', remark: '', modified: '2026-01-01T00:00:00Z', disabled: false,
  disable_index: false, enable_sign: false, seed_policy: 'inherit', order_by: '', order_direction: '',
  extract_folder: '', web_proxy: false, webdav_policy: '302_redirect', proxy_range: false, down_proxy_url: '', disable_proxy_sign: false,
}
const seedMeta: Meta = {
  id: 1, path: '/local/sec', read_users: [], read_users_sub: false, write_users: [], write_users_sub: false,
  password: 'pw', p_sub: false, write: false, w_sub: false, hide: '', h_sub: false, readme: '', r_sub: false, header: '', header_sub: false,
}
const seedShare: Share = {
  id: 'sh1', expires: null, pwd: '', accessed: 0, max_accessed: 0, disabled: false, remark: '',
  readme: '', header: '', order_by: '', order_direction: '', extract_folder: '', files: ['/local/a'], creator: 'admin', creator_role: 2,
}

function makeEncryptedBackupJson(pw: string): string {
  const encObj = (o: object) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, encryptBackupValue(v, pw)]))
  return JSON.stringify({
    encrypted: encryptBackupValue('encrypted', pw),
    settings: [encObj(seedSetting)],
    users: [encObj(seedAdmin), encObj(seedAlice)],
    storages: [encObj(seedStorage)],
    metas: [encObj(seedMeta)],
    shares: [encObj(seedShare)],
  })
}

let origCreateObjectURL: typeof URL.createObjectURL | undefined
let origRevokeObjectURL: typeof URL.revokeObjectURL | undefined

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureManageDict('zh-CN')
})

beforeEach(() => {
  mocks.settingList.mockReset().mockResolvedValue(ok([seedSetting]))
  mocks.settingSave.mockReset().mockResolvedValue(ok(null))
  mocks.userList.mockReset().mockResolvedValue(ok({ content: [seedAdmin, seedAlice], total: 2 }))
  mocks.userCreate.mockReset().mockResolvedValue(ok(null))
  mocks.userUpdate.mockReset().mockResolvedValue(ok(null))
  mocks.storageList.mockReset().mockResolvedValue(ok({ content: [seedStorage], total: 1 }))
  mocks.storageCreate.mockReset().mockResolvedValue(ok({ id: 2 }))
  mocks.storageUpdate.mockReset().mockResolvedValue(ok(null))
  mocks.metaList.mockReset().mockResolvedValue(ok({ content: [seedMeta], total: 1 }))
  mocks.metaCreate.mockReset().mockResolvedValue(ok(null))
  mocks.metaUpdate.mockReset().mockResolvedValue(ok(null))
  mocks.shareList.mockReset().mockResolvedValue(ok({ content: [seedShare], total: 1 }))
  mocks.shareCreate.mockReset().mockResolvedValue(ok(seedShare))
  mocks.shareUpdate.mockReset().mockResolvedValue(ok(seedShare))
  mocks.refreshPublicSettings.mockReset().mockResolvedValue(true)
  mocks.invalidateTree.mockReset(); mocks.resetTree.mockReset(); mocks.invalidateRootIcons.mockReset()
  mocks.toastSuccess.mockReset(); mocks.toastError.mockReset()

  origCreateObjectURL = URL.createObjectURL
  origRevokeObjectURL = URL.revokeObjectURL
  URL.createObjectURL = vi.fn(() => 'blob:mock-backup')
  URL.revokeObjectURL = vi.fn()
})

afterEach(async () => {
  vi.useRealTimers()
  cleanup()
  document.querySelectorAll('.scrim').forEach((el) => el.remove())
  vi.restoreAllMocks()
  if (origCreateObjectURL) URL.createObjectURL = origCreateObjectURL
  if (origRevokeObjectURL) URL.revokeObjectURL = origRevokeObjectURL
  await setLocale('zh-CN')
})

describe('BackupPage', () => {
  it('exports checked sections with optional password and downloads openlist_backup_<ts>.json', async () => {
    const downloads: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })

    render(() => <BackupPage />)
    fireEvent.click(screen.getByRole('checkbox', { name: '分享' }))
    fireEvent.input(screen.getByLabelText('加密密码（可选）'), { target: { value: 'export-pw' } })
    fireEvent.click(screen.getByRole('button', { name: '导出备份' }))

    await waitFor(() => expect(downloads).toHaveLength(1))
    expect(downloads[0]).toMatch(/^openlist_backup_\d+\.json$/)
    expect(mocks.settingList).toHaveBeenCalledTimes(1)
    expect(mocks.shareList).not.toHaveBeenCalled()
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    expect(mocks.toastSuccess).toHaveBeenCalled()
  })

  it('defers URL.revokeObjectURL via setTimeout instead of revoking synchronously during a.click()', async () => {
    vi.useFakeTimers()
    let clicked = false
    let revokedDuringClick = false
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      clicked = true
      revokedDuringClick = (URL.revokeObjectURL as ReturnType<typeof vi.fn>).mock.calls.length > 0
    })

    render(() => <BackupPage />)
    fireEvent.click(screen.getByRole('button', { name: '导出备份' }))
    for (let i = 0; i < 12; i++) await Promise.resolve()

    expect(clicked).toBe(true)
    expect(revokedDuringClick).toBe(false)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(9999)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-backup')
  })

  it('unlocks encrypted backup preview, shows 5 section counts, override warning, danger confirm, and summary list', async () => {
    const downloads: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
    mocks.storageUpdate.mockResolvedValueOnce({ code: 500, message: 'driver init failed', data: null })

    const { container } = render(() => <BackupPage />)
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement

    // Invalid file shows error alert
    fireEvent.change(fileInput, { target: { files: [new File(['{bad'], 'broken.json', { type: 'application/json' })] } })
    expect(await screen.findByRole('alert')).toBeTruthy()

    // Encrypted file prompts unlock
    const encFile = new File([makeEncryptedBackupJson('unlock-pw')], 'old_backup.json', { type: 'application/json' })
    fireEvent.change(fileInput, { target: { files: [encFile] } })
    const unlockInput = await screen.findByLabelText('解密密码')
    fireEvent.input(unlockInput, { target: { value: 'wrong-pw' } })
    fireEvent.click(screen.getByRole('button', { name: '解锁' }))
    expect(await screen.findByRole('alert')).toBeTruthy()

    fireEvent.input(unlockInput, { target: { value: 'unlock-pw' } })
    fireEvent.click(screen.getByRole('button', { name: '解锁' }))

    expect(await screen.findByRole('checkbox', { name: '设置（1 项）' })).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: '用户（2 项）' })).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: '存储（1 项）' })).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: '元信息（1 项）' })).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: '分享（1 项）' })).toBeTruthy()

    fireEvent.click(screen.getByRole('switch', { name: '覆盖已有项' }))
    expect(screen.getByText(/当前登录管理员将被自动跳过/)).toBeTruthy()
    expect(screen.getByText(/明文快照/)).toBeTruthy()

    // Cancel confirm does nothing
    fireEvent.click(screen.getByRole('button', { name: '开始恢复' }))
    const dlg1 = await screen.findByRole('dialog')
    fireEvent.click(within(dlg1).getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(mocks.settingSave).not.toHaveBeenCalled()

    // Confirm danger dialog runs snapshot + restore + summary + refreshes
    fireEvent.click(screen.getByRole('button', { name: '开始恢复' }))
    const dlg2 = await screen.findByRole('dialog')
    const okBtn = within(dlg2).getByRole('button', { name: '开始恢复' })
    expect(okBtn.className).toContain('danger')
    fireEvent.click(okBtn)

    await waitFor(() => expect(screen.getByText('成功 4 · 跳过 1 · 失败 1')).toBeTruthy())
    expect(downloads).toHaveLength(1)
    expect(downloads[0]).toMatch(/^openlist_backup_\d+\.json$/)

    const logList = screen.getByRole('list')
    expect(within(logList).getByText('设置')).toBeTruthy()
    expect(within(logList).queryByText('settings')).toBeNull()
    expect(within(logList).getByText('admin')).toBeTruthy()
    expect(within(logList).getByText('当前登录管理员（已跳过以防会话失效）')).toBeTruthy()
    expect(within(logList).getByText('driver init failed')).toBeTruthy()

    expect(mocks.refreshPublicSettings).toHaveBeenCalledTimes(1)
    expect(mocks.invalidateTree).toHaveBeenCalledWith('/')
    expect(mocks.resetTree).toHaveBeenCalledWith('/')
    expect(mocks.invalidateRootIcons).toHaveBeenCalledTimes(1)
  })

  it('localizes export failure toasts without hardcoded English in both zh-CN and en', async () => {
    mocks.settingList.mockResolvedValueOnce({ code: 500, message: '', data: null })
    const r = render(() => <BackupPage />)
    fireEvent.click(screen.getByRole('button', { name: '导出备份' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('导出「设置」失败'))

    mocks.toastError.mockClear()
    mocks.userList.mockResolvedValueOnce({ code: 500, message: '', data: null })
    fireEvent.click(screen.getByRole('button', { name: '导出备份' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('导出「用户」失败'))

    await ensureManageDict('en')
    await setLocale('en')
    mocks.toastError.mockClear()
    mocks.settingList.mockResolvedValueOnce({ code: 500, message: '', data: null })
    fireEvent.click(screen.getByRole('button', { name: 'Export backup' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('Failed to export Settings'))

    mocks.toastError.mockClear()
    mocks.settingList.mockResolvedValueOnce({ code: 500, message: 'quota exceeded', data: null })
    fireEvent.click(screen.getByRole('button', { name: 'Export backup' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('Failed to export Settings: quota exceeded'))
    r.unmount()
  })

  it('localizes override-mode section load failures and avoids raw section names in restore log', async () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    // First userList call is for pre-override snapshot export; second is for override restore lookup
    mocks.userList
      .mockResolvedValueOnce(ok({ content: [seedAdmin], total: 1 }))
      .mockResolvedValueOnce({ code: 500, message: '', data: null })

    const plainBackup = JSON.stringify({
      encrypted: '',
      settings: [seedSetting],
      users: [seedAlice],
      storages: [],
      metas: [],
      shares: [],
    })

    const { container } = render(() => <BackupPage />)
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(fileInput, { target: { files: [new File([plainBackup], 'b.json', { type: 'application/json' })] } })
    expect(await screen.findByRole('checkbox', { name: '用户（1 项）' })).toBeTruthy()

    fireEvent.click(screen.getByRole('switch', { name: '覆盖已有项' }))
    fireEvent.click(screen.getByRole('button', { name: '开始恢复' }))
    const dlg = await screen.findByRole('dialog')
    fireEvent.click(within(dlg).getByRole('button', { name: '开始恢复' }))

    await waitFor(() => expect(screen.getByText('成功 1 · 跳过 0 · 失败 1')).toBeTruthy())
    const logList = screen.getByRole('list')
    expect(within(logList).getByText('加载「用户」列表失败')).toBeTruthy()
    expect(within(logList).queryByText('users')).toBeNull()
    expect(within(logList).queryByText('settings')).toBeNull()
    expect(within(logList).queryByText(/Failed to load/)).toBeNull()

    await ensureManageDict('en')
    await setLocale('en')
    expect(await within(logList).findByText('Failed to load Users')).toBeTruthy()
    expect(within(logList).queryByText('users')).toBeNull()
    expect(within(logList).queryByText('settings')).toBeNull()
  })
})

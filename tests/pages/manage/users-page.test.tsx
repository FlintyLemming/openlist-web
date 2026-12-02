import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SshPublicKey } from '~/api/me'
import type { User } from '~/api/types'
import { setLocale } from '~/i18n'
import { ensureManageDict } from '~/pages/manage/i18n'
import { Perm } from '~/state/session'

const mocks = vi.hoisted(() => ({
  userList: vi.fn(),
  userCreate: vi.fn(),
  userUpdate: vi.fn(),
  userDelete: vi.fn(),
  userCancel2fa: vi.fn(),
  userDelCache: vi.fn(),
  userSshKeyList: vi.fn(),
  userSshKeyDelete: vi.fn(),
  pickServerFolder: vi.fn(),
  signedOut: vi.fn(),
  refreshMe: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  me: { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false, allow_ldap: true } as User | null,
}))

vi.mock('~/api/user', async (orig) => ({
  ...(await orig<object>()),
  userList: (...a: unknown[]) => mocks.userList(...a),
  userCreate: (...a: unknown[]) => mocks.userCreate(...a),
  userUpdate: (...a: unknown[]) => mocks.userUpdate(...a),
  userDelete: (...a: unknown[]) => mocks.userDelete(...a),
  userCancel2fa: (...a: unknown[]) => mocks.userCancel2fa(...a),
  userDelCache: (...a: unknown[]) => mocks.userDelCache(...a),
  userSshKeyList: (...a: unknown[]) => mocks.userSshKeyList(...a),
  userSshKeyDelete: (...a: unknown[]) => mocks.userSshKeyDelete(...a),
}))
vi.mock('~/pages/manage/path', async (orig) => ({
  ...(await orig<object>()),
  pickServerFolder: (...a: unknown[]) => mocks.pickServerFolder(...a),
}))
vi.mock('~/ui/Toast', () => ({
  toast: { success: (...a: unknown[]) => mocks.toastSuccess(...a), error: (...a: unknown[]) => mocks.toastError(...a) },
}))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => mocks.me,
  isAdmin: () => mocks.me?.role === 2,
  account: () => (mocks.me ? `${mocks.me.id}\n${mocks.me.username}\n${mocks.me.base_path}` : ''),
  signedOut: (...a: unknown[]) => mocks.signedOut(...a),
  refreshMe: (...a: unknown[]) => mocks.refreshMe(...a),
}))

import UsersPage from '~/pages/manage/users/UsersPage'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const ADMIN: User = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false, sso_id: 'sso-admin', allow_ldap: true }
const ADMIN2: User = { id: 4, username: 'admin2', base_path: '/', role: 2, permission: 0x71ff, disabled: false, sso_id: '', allow_ldap: false }
const GUEST: User = { id: 2, username: 'guest', base_path: '/', role: 1, permission: 0, disabled: true, sso_id: '', allow_ldap: false }
const TESTER: User = {
  id: 3, username: 'tester', base_path: '/本地存储', role: 0,
  permission: (1 << Perm.Write) | (1 << Perm.Rename) | (1 << Perm.Share),
  disabled: false, sso_id: 'sso-keep-42', allow_ldap: true,
}

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureManageDict('zh-CN')
})

beforeEach(() => {
  mocks.me = { ...ADMIN }
  mocks.userList.mockReset().mockResolvedValue(ok({ content: [ADMIN, GUEST, TESTER], total: 3 }))
  mocks.userCreate.mockReset().mockResolvedValue(ok(null))
  mocks.userUpdate.mockReset().mockResolvedValue(ok(null))
  mocks.userDelete.mockReset().mockResolvedValue(ok(null))
  mocks.userCancel2fa.mockReset().mockResolvedValue(ok(null))
  mocks.userDelCache.mockReset().mockResolvedValue(ok(null))
  mocks.userSshKeyList.mockReset().mockResolvedValue(ok({ content: [] as SshPublicKey[], total: 0 }))
  mocks.userSshKeyDelete.mockReset().mockResolvedValue(ok(null))
  mocks.pickServerFolder.mockReset().mockResolvedValue('/team/docs')
  mocks.signedOut.mockReset()
  mocks.refreshMe.mockReset().mockResolvedValue(null)
  mocks.toastSuccess.mockReset()
  mocks.toastError.mockReset()
})

afterEach(() => {
  cleanup()
  document.querySelectorAll('.scrim').forEach((el) => el.parentElement?.remove())
})

describe('UsersPage', () => {
  it('renders table without 2FA column, hides Delete on admin/guest rows, and handles cancel2fa/delCache/delete', async () => {
    render(() => <UsersPage />)
    await screen.findByText('tester')

    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent?.trim())
    expect(headers).toEqual(['用户名', '角色', '基础路径', '权限', '状态', '操作'])
    expect(headers.some((h) => h?.includes('2FA'))).toBe(false)

    const [rAdmin, rGuest, rTester] = screen.getAllByRole('row').slice(1)
    expect(within(rAdmin!).getByText('管理员')).toBeTruthy()
    expect(within(rAdmin!).getByText('全部权限')).toBeTruthy()
    expect(within(rAdmin!).getByText('已启用')).toBeTruthy()
    expect(within(rAdmin!).queryByRole('button', { name: '删除' })).toBeNull()

    expect(within(rGuest!).getByText('访客')).toBeTruthy()
    expect(within(rGuest!).getByText('无')).toBeTruthy()
    expect(within(rGuest!).getByText('已停用')).toBeTruthy()
    expect(within(rGuest!).queryByRole('button', { name: '删除' })).toBeNull()

    expect(within(rTester!).getByText('普通用户')).toBeTruthy()
    expect(within(rTester!).getByText('/本地存储')).toBeTruthy()
    expect(within(rTester!).getByText('分享 · 新建和上传 · 重命名')).toBeTruthy()

    fireEvent.click(within(rTester!).getByRole('button', { name: '取消 2FA' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '取消 2FA' }))
    await waitFor(() => expect(mocks.userCancel2fa).toHaveBeenCalledWith(3))

    fireEvent.click(within(rTester!).getByRole('button', { name: '清除缓存' }))
    await waitFor(() => expect(mocks.userDelCache).toHaveBeenCalledWith('tester'))

    fireEvent.click(within(rTester!).getByRole('button', { name: '删除' }))
    const delBtn = within(await screen.findByRole('dialog')).getByRole('button', { name: '删除' })
    expect(delBtn.classList.contains('danger')).toBe(true)
    fireEvent.click(delBtn)
    await waitFor(() => expect(mocks.userDelete).toHaveBeenCalledWith(3))
  })

  it('edits user with read-only role, v4.2.10 warning InfoBar, plaintext password, and preserved sso_id', async () => {
    render(() => <UsersPage />)
    await screen.findByText('tester')

    fireEvent.click(within(screen.getByText('tester').closest('tr')!).getByRole('button', { name: '编辑' }))
    const dlg = await screen.findByRole('dialog')
    expect(dlg.querySelector('.infobar')?.textContent).toMatch(/退出登录|通行密钥/)
    expect((within(dlg).getByLabelText('角色') as HTMLSelectElement).disabled).toBe(true)

    fireEvent.click(within(dlg).getByLabelText('自定义分享 ID'))
    fireEvent.input(within(dlg).getByLabelText('密码'), { target: { value: 'PlainPass99' } })
    fireEvent.click(within(dlg).getByRole('button', { name: '确定' }))

    await waitFor(() => expect(mocks.userUpdate).toHaveBeenCalledTimes(1))
    expect(mocks.userUpdate.mock.calls[0]![0]).toEqual({
      id: 3, username: 'tester', password: 'PlainPass99', base_path: '/本地存储', role: 0,
      permission: TESTER.permission | (1 << Perm.CustomShareId), disabled: false, sso_id: 'sso-keep-42', allow_ldap: true,
    })
    expect(mocks.signedOut).not.toHaveBeenCalled()
  })

  it('locks username/password/role when editing guest while allowing base_path, permissions, disabled, and allow_ldap', async () => {
    render(() => <UsersPage />)
    await screen.findByText('guest')

    fireEvent.click(within(screen.getByText('guest').closest('tr')!).getByRole('button', { name: '编辑' }))
    const dlg = await screen.findByRole('dialog')
    expect((within(dlg).getByLabelText('用户名') as HTMLInputElement).disabled).toBe(true)
    expect((within(dlg).getByLabelText('密码') as HTMLInputElement).disabled).toBe(true)
    expect((within(dlg).getByLabelText('角色') as HTMLSelectElement).disabled).toBe(true)

    const baseInput = within(dlg).getByLabelText('基础路径') as HTMLInputElement
    expect(baseInput.disabled).toBe(false)
    fireEvent.input(baseInput, { target: { value: '/public' } })
    fireEvent.click(within(dlg).getByLabelText('查看隐藏文件'))
    fireEvent.click(within(dlg).getByLabelText('停用此用户'))
    fireEvent.click(within(dlg).getByLabelText('允许 LDAP 登录'))
    fireEvent.click(within(dlg).getByRole('button', { name: '确定' }))

    await waitFor(() => expect(mocks.userUpdate).toHaveBeenCalledTimes(1))
    expect(mocks.userUpdate.mock.calls[0]![0]).toEqual({
      id: 2, username: 'guest', password: '', base_path: '/public', role: 1,
      permission: 1 << Perm.SeeHides, disabled: false, sso_id: '', allow_ldap: true,
    })
  })

  it('disables the disabled switch for any admin and calls signedOut after editing the current admin', async () => {
    mocks.userList.mockResolvedValue(ok({ content: [ADMIN, ADMIN2], total: 2 }))
    render(() => <UsersPage />)
    await screen.findByText('admin2')

    fireEvent.click(within(screen.getByText('admin2').closest('tr')!).getByRole('button', { name: '编辑' }))
    let dlg = await screen.findByRole('dialog')
    expect((within(dlg).getByLabelText('停用此用户') as HTMLInputElement).disabled).toBe(true)
    fireEvent.click(within(dlg).getByRole('button', { name: '确定' }))
    await waitFor(() => expect(mocks.userUpdate).toHaveBeenCalledTimes(1))
    expect(mocks.signedOut).not.toHaveBeenCalled()

    mocks.userUpdate.mockClear()
    fireEvent.click(within(screen.getByText('admin').closest('tr')!).getByRole('button', { name: '编辑' }))
    dlg = await screen.findByRole('dialog')
    expect((within(dlg).getByLabelText('停用此用户') as HTMLInputElement).disabled).toBe(true)
    fireEvent.click(within(dlg).getByRole('button', { name: '确定' }))

    await waitFor(() => expect(mocks.userUpdate).toHaveBeenCalledTimes(1))
    expect(mocks.userUpdate.mock.calls[0]![0]).toMatchObject({ id: 1, role: 2, disabled: false, sso_id: 'sso-admin' })
    expect(mocks.signedOut).toHaveBeenCalledWith({ replace: true, redirect: '/@manage/users' })
  })

  it('creates a new user with fixed role 0, default allow_ldap true, and pickServerFolder base_path', async () => {
    render(() => <UsersPage />)
    await screen.findByText('admin')

    fireEvent.click(screen.getByRole('button', { name: '新建用户' }))
    const dlg = await screen.findByRole('dialog')
    expect((within(dlg).getByLabelText('角色') as HTMLSelectElement).disabled).toBe(true)
    expect((within(dlg).getByLabelText('角色') as HTMLSelectElement).value).toBe('0')
    expect((within(dlg).getByLabelText('允许 LDAP 登录') as HTMLInputElement).checked).toBe(true)

    fireEvent.input(within(dlg).getByLabelText('用户名'), { target: { value: 'bob' } })
    fireEvent.input(within(dlg).getByLabelText('密码'), { target: { value: 'Secret123' } })
    fireEvent.click(within(dlg).getByRole('button', { name: '浏览…' }))
    await waitFor(() => expect(mocks.pickServerFolder).toHaveBeenCalledWith({ title: '选择文件夹', initial: '/', base: '/' }))
    expect((within(dlg).getByLabelText('基础路径') as HTMLInputElement).value).toBe('/team/docs')

    fireEvent.click(within(dlg).getByLabelText('新建和上传'))
    fireEvent.click(within(dlg).getByLabelText('分享'))
    fireEvent.click(within(dlg).getByRole('button', { name: '确定' }))

    await waitFor(() => expect(mocks.userCreate).toHaveBeenCalledTimes(1))
    expect(mocks.userCreate.mock.calls[0]![0]).toEqual({
      id: 0, username: 'bob', password: 'Secret123', base_path: '/team/docs', role: 0,
      permission: (1 << Perm.Write) | (1 << Perm.Share), disabled: false, sso_id: '', allow_ldap: true,
    })
  })

  it('opens UserSshKeysDialog, loads keys via userSshKeyList(uid), and deletes via userSshKeyDelete(id)', async () => {
    const keys: SshPublicKey[] = [
      { id: 9, title: 'work-laptop', fingerprint: 'SHA256:abcdef1234', added_time: '2026-12-01T08:00:00Z', last_used_time: '' },
    ]
    mocks.userSshKeyList.mockResolvedValueOnce(ok({ content: keys, total: 1 })).mockResolvedValueOnce(ok({ content: [], total: 0 }))

    render(() => <UsersPage />)
    await screen.findByText('tester')
    fireEvent.click(within(screen.getByText('tester').closest('tr')!).getByRole('button', { name: 'SSH 公钥' }))

    await waitFor(() => expect(mocks.userSshKeyList).toHaveBeenCalledWith(3))
    const sshDlg = await screen.findByRole('dialog')
    expect(await within(sshDlg).findByText('work-laptop')).toBeTruthy()
    expect(within(sshDlg).getByText('SHA256:abcdef1234')).toBeTruthy()

    fireEvent.click(within(sshDlg).getByRole('button', { name: '删除' }))
    const dlgs = await screen.findAllByRole('dialog')
    const delBtn = within(dlgs[dlgs.length - 1]!).getByRole('button', { name: '删除' })
    expect(delBtn.classList.contains('danger')).toBe(true)
    fireEvent.click(delBtn)

    await waitFor(() => expect(mocks.userSshKeyDelete).toHaveBeenCalledWith(9))
    await waitFor(() => expect(mocks.userSshKeyList).toHaveBeenCalledTimes(2))
  })

  it('truncates >4 permissions, cancels delete cleanly, and surfaces self-edit errors without signing out', async () => {
    const power: User = { ...TESTER, id: 5, username: 'power', permission: (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4) | (1 << 14) }
    mocks.userList.mockResolvedValueOnce(ok({ content: [ADMIN, power], total: 2 }))
    render(() => <UsersPage />)
    await screen.findByText('power')
    expect(screen.getByText(/等 6 项$/)).toBeTruthy()

    fireEvent.click(within(screen.getByText('power').closest('tr')!).getByRole('button', { name: '删除' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(mocks.userDelete).not.toHaveBeenCalled()

    mocks.userUpdate.mockResolvedValueOnce({ code: 500, message: 'update failed', data: null })
    fireEvent.click(within(screen.getByText('admin').closest('tr')!).getByRole('button', { name: '编辑' }))
    const editDlg = await screen.findByRole('dialog')
    fireEvent.click(within(editDlg).getByRole('button', { name: '确定' }))
    expect((await within(editDlg).findByRole('alert')).textContent).toContain('update failed')
    expect(mocks.signedOut).not.toHaveBeenCalled()
  })

  it('calls refreshMe when canceling 2FA on the current admin row but not on another user', async () => {
    render(() => <UsersPage />)
    await screen.findByText('tester')

    fireEvent.click(within(screen.getByText('tester').closest('tr')!).getByRole('button', { name: '取消 2FA' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '取消 2FA' }))
    await waitFor(() => expect(mocks.userCancel2fa).toHaveBeenCalledWith(3))
    expect(mocks.refreshMe).not.toHaveBeenCalled()

    fireEvent.click(within(screen.getByText('admin').closest('tr')!).getByRole('button', { name: '取消 2FA' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '取消 2FA' }))
    await waitFor(() => expect(mocks.userCancel2fa).toHaveBeenCalledWith(1))
    await waitFor(() => expect(mocks.refreshMe).toHaveBeenCalledTimes(1))

    mocks.userCancel2fa.mockResolvedValueOnce({ code: 500, message: 'fail', data: null })
    fireEvent.click(within(screen.getByText('admin').closest('tr')!).getByRole('button', { name: '取消 2FA' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '取消 2FA' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled())
    expect(mocks.refreshMe).toHaveBeenCalledTimes(1)
  })
})

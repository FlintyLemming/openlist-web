import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SshPublicKey, WebauthnCred } from '~/api/me'
import type { User } from '~/api/types'
import { Perm } from '~/state/session'

const mocks = vi.hoisted(() => ({
  me: null as User | null,
  settings: {} as Record<string, string>,
  signedOut: vi.fn(), refreshMe: vi.fn(),
  meUpdate: vi.fn(), twoFaGenerate: vi.fn(), twoFaVerify: vi.fn(), adminCancel2fa: vi.fn(),
  authnCredentials: vi.fn(), authnBeginRegister: vi.fn(), authnFinishRegister: vi.fn(), authnDelete: vi.fn(),
  sshKeyList: vi.fn(), sshKeyAdd: vi.fn(), sshKeyDelete: vi.fn(),
  toastSuccess: vi.fn(), toastError: vi.fn(), copyText: vi.fn(),
}))

vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => mocks.me,
  isAdmin: () => mocks.me?.role === 2,
  permBit: (p: number) => !!mocks.me && (((mocks.me.permission >> p) & 1) === 1),
  account: () => (mocks.me ? `${mocks.me.id}\n${mocks.me.username}\n${mocks.me.base_path}` : ''),
  setting: (k: string) => mocks.settings[k] ?? '',
  settingBool: (k: string) => mocks.settings[k] === 'true' || mocks.settings[k] === '1',
  signedOut: (...a: unknown[]) => mocks.signedOut(...a),
  refreshMe: (...a: unknown[]) => mocks.refreshMe(...a),
}))
vi.mock('~/api/me', () => ({
  meUpdate: (...a: unknown[]) => mocks.meUpdate(...a),
  twoFaGenerate: (...a: unknown[]) => mocks.twoFaGenerate(...a),
  twoFaVerify: (...a: unknown[]) => mocks.twoFaVerify(...a),
  adminCancel2fa: (...a: unknown[]) => mocks.adminCancel2fa(...a),
  authnCredentials: (...a: unknown[]) => mocks.authnCredentials(...a),
  authnBeginRegister: (...a: unknown[]) => mocks.authnBeginRegister(...a),
  authnFinishRegister: (...a: unknown[]) => mocks.authnFinishRegister(...a),
  authnDelete: (...a: unknown[]) => mocks.authnDelete(...a),
  sshKeyList: (...a: unknown[]) => mocks.sshKeyList(...a),
  sshKeyAdd: (...a: unknown[]) => mocks.sshKeyAdd(...a),
  sshKeyDelete: (...a: unknown[]) => mocks.sshKeyDelete(...a),
}))
vi.mock('~/ui/Toast', () => ({
  toast: { success: (...a: unknown[]) => mocks.toastSuccess(...a), error: (...a: unknown[]) => mocks.toastError(...a), info: vi.fn() },
}))
vi.mock('~/lib/copytext', () => ({ copyText: (...a: unknown[]) => mocks.copyText(...a) }))

import { appConfig } from '~/config'
import { setLocale } from '~/i18n'
import { confirmLeave, setDirtyGuard } from '~/pages/manage/context'
import { ensureManageDict } from '~/pages/manage/i18n'
import ProfilePage, { acceptSsoBindMessage, passkeyRegisterSupported } from '~/pages/manage/profile/ProfilePage'
import { initRouter, loc } from '~/state/router'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const baseUser = (): User => ({ id: 3, username: 'tester', base_path: '/', role: 0, permission: 248, disabled: false, otp: false, sso_id: '' })

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureManageDict('zh-CN')
})

beforeEach(() => {
  mocks.me = baseUser()
  mocks.settings = {}
  for (const fn of [
    mocks.signedOut, mocks.refreshMe, mocks.meUpdate, mocks.twoFaGenerate, mocks.twoFaVerify, mocks.adminCancel2fa,
    mocks.authnCredentials, mocks.authnBeginRegister, mocks.authnFinishRegister, mocks.authnDelete,
    mocks.sshKeyList, mocks.sshKeyAdd, mocks.sshKeyDelete, mocks.toastSuccess, mocks.toastError, mocks.copyText,
  ]) fn.mockReset()
  mocks.refreshMe.mockResolvedValue(mocks.me)
  mocks.meUpdate.mockResolvedValue(ok(null))
  mocks.twoFaGenerate.mockResolvedValue(ok({ qr: 'data:image/png;base64,QUFB', secret: 'JBSWY3DPEHPK3PXP' }))
  mocks.twoFaVerify.mockResolvedValue(ok(null))
  mocks.adminCancel2fa.mockResolvedValue(ok(null))
  mocks.authnCredentials.mockResolvedValue(ok([] as WebauthnCred[]))
  mocks.authnFinishRegister.mockResolvedValue(ok('ok'))
  mocks.authnDelete.mockResolvedValue(ok('ok'))
  mocks.sshKeyList.mockResolvedValue(ok({ content: [] as SshPublicKey[], total: 0 }))
  mocks.sshKeyAdd.mockResolvedValue(ok(null))
  mocks.sshKeyDelete.mockResolvedValue(ok(null))
  mocks.copyText.mockResolvedValue(true)
  history.replaceState(null, '', '/@manage')
  initRouter('/')
})

afterEach(() => {
  cleanup()
  setDirtyGuard(null)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.querySelectorAll('.scrim').forEach((el) => el.parentElement?.remove())
})

describe('ProfilePage: account form', () => {
  it('disables save when unchanged, blocks password mismatch, and signs out on plaintext update', async () => {
    mocks.me = { ...baseUser(), sso_id: 'bound-sso-1' }
    render(() => <ProfilePage />)
    const btn = screen.getByRole('button', { name: '保存' }) as HTMLButtonElement
    expect(btn.disabled).toBe(true)

    fireEvent.input(screen.getByLabelText('新密码'), { target: { value: 'secret123' } })
    fireEvent.input(screen.getByLabelText('确认密码'), { target: { value: 'different' } })
    fireEvent.click(btn)
    expect((await screen.findByRole('alert')).textContent).toContain('两次输入的密码不一致')
    expect(mocks.meUpdate).not.toHaveBeenCalled()

    fireEvent.input(screen.getByLabelText('用户名'), { target: { value: 'tester-new' } })
    fireEvent.input(screen.getByLabelText('确认密码'), { target: { value: 'secret123' } })
    fireEvent.click(btn)

    await waitFor(() =>
      expect(mocks.meUpdate).toHaveBeenCalledWith({ username: 'tester-new', password: 'secret123', sso_id: 'bound-sso-1' }),
    )
    await waitFor(() => expect(mocks.signedOut).toHaveBeenCalledWith({ replace: true, redirect: '/@manage' }))
  })

  it('registers setDirtyGuard when account inputs change and clears it on unmount', async () => {
    const { unmount } = render(() => <ProfilePage />)
    expect(await confirmLeave()).toBe(true)

    fireEvent.input(screen.getByLabelText('新密码'), { target: { value: 'abc' } })
    const p1 = confirmLeave()
    const dlg1 = await screen.findByRole('dialog')
    fireEvent.click(dlg1.querySelector<HTMLButtonElement>('.dlg-foot .btn:not(.danger)')!)
    expect(await p1).toBe(false)

    const p2 = confirmLeave()
    const dlg2 = await screen.findByRole('dialog')
    fireEvent.click(dlg2.querySelector<HTMLButtonElement>('.dlg-foot .btn.danger')!)
    expect(await p2).toBe(true)

    unmount()
    expect(await confirmLeave()).toBe(true)
  })
})

describe('ProfilePage: 2FA', () => {
  it('generates QR code & secret and verifies code when otp is false', async () => {
    render(() => <ProfilePage />)
    fireEvent.click(screen.getByRole('button', { name: '启用两步验证' }))
    const img = (await screen.findByAltText('两步验证二维码')) as HTMLImageElement
    expect(img.getAttribute('src')).toBe('data:image/png;base64,QUFB')
    expect(document.body.textContent).toContain('JBSWY3DPEHPK3PXP')

    fireEvent.input(screen.getByLabelText('验证码'), { target: { value: '654321' } })
    fireEvent.click(screen.getByRole('button', { name: '验证并启用' }))
    await waitFor(() => expect(mocks.twoFaVerify).toHaveBeenCalledWith('654321', 'JBSWY3DPEHPK3PXP'))
    await waitFor(() => expect(mocks.refreshMe).toHaveBeenCalledTimes(1))
  })

  it('hides cancel for non-admins and lets admin cancel own 2FA after confirmation', async () => {
    mocks.me = { ...baseUser(), role: 0, otp: true }
    const r1 = render(() => <ProfilePage />)
    expect(r1.container.textContent).toContain('已启用')
    expect(r1.container.textContent).toContain('请联系管理员取消 2FA')
    expect(screen.queryByRole('button', { name: '取消 2FA' })).toBeNull()
    r1.unmount()

    mocks.me = { ...baseUser(), id: 1, username: 'admin', role: 2, otp: true }
    render(() => <ProfilePage />)
    fireEvent.click(screen.getByRole('button', { name: '取消 2FA' }))
    const dlg = await screen.findByRole('dialog')
    fireEvent.click(within(dlg).getByRole('button', { name: '取消 2FA' }))
    await waitFor(() => expect(mocks.adminCancel2fa).toHaveBeenCalledWith(1))
    await waitFor(() => expect(mocks.refreshMe).toHaveBeenCalledTimes(1))
  })
})

describe('ProfilePage: Passkey / WebAuthn', () => {
  const stubWebauthn = (opts: { secure: boolean; parse?: ReturnType<typeof vi.fn>; create?: ReturnType<typeof vi.fn> }) => {
    vi.stubGlobal('isSecureContext', opts.secure)
    vi.stubGlobal('PublicKeyCredential', opts.parse ? { parseCreationOptionsFromJSON: opts.parse } : undefined)
    if (opts.create) Object.defineProperty(navigator, 'credentials', { configurable: true, value: { create: opts.create } })
  }

  it('hides card when disabled, and disables button with fallback hint when insecure or unsupported', () => {
    mocks.settings = { webauthn_login_enabled: 'false' }
    const r0 = render(() => <ProfilePage />)
    expect(screen.queryByText('通行密钥（Passkey）')).toBeNull()
    expect(mocks.authnCredentials).not.toHaveBeenCalled()
    r0.unmount()

    mocks.settings = { webauthn_login_enabled: 'true' }
    stubWebauthn({ secure: false, parse: vi.fn() })
    expect(passkeyRegisterSupported()).toBe(false)
    const r1 = render(() => <ProfilePage />)
    expect((screen.getByRole('button', { name: '添加通行密钥' }) as HTMLButtonElement).disabled).toBe(true)
    expect(r1.container.textContent).toContain('HTTPS')
    r1.unmount()

    stubWebauthn({ secure: true })
    expect(passkeyRegisterSupported()).toBe(false)
    render(() => <ProfilePage />)
    expect((screen.getByRole('button', { name: '添加通行密钥' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('lists, deletes, registers passkeys, and treats NotAllowedError as silent cancel', async () => {
    mocks.settings = { webauthn_login_enabled: 'true' }
    mocks.authnCredentials.mockResolvedValueOnce(ok([{ id: 'cred-1', fingerprint: 'AA BB CC DD' }]))
    const parsedOpts = { challenge: new Uint8Array([1, 2]) }
    const credJson = { id: 'new-cred', rawId: 'new-cred', type: 'public-key' }
    const create = vi.fn().mockResolvedValueOnce({ toJSON: () => credJson })
    stubWebauthn({ secure: true, parse: vi.fn(() => parsedOpts), create })
    mocks.authnBeginRegister.mockResolvedValue(
      ok({ session: 'reg-sess', options: { publicKey: { challenge: 'AQI' } as unknown as PublicKeyCredentialCreationOptionsJSON } }),
    )

    render(() => <ProfilePage />)
    expect(await screen.findByText('AA BB CC DD')).toBeTruthy()
    const row = screen.getByText('AA BB CC DD').closest('li')!
    fireEvent.click(within(row).getByRole('button', { name: '删除' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '删除' }))
    await waitFor(() => expect(mocks.authnDelete).toHaveBeenCalledWith('cred-1'))

    const addBtn = screen.getByRole('button', { name: '添加通行密钥' }) as HTMLButtonElement
    fireEvent.click(addBtn)
    await waitFor(() => expect(create).toHaveBeenCalledWith({ publicKey: parsedOpts }))
    await waitFor(() => expect(mocks.authnFinishRegister).toHaveBeenCalledWith('reg-sess', JSON.stringify(credJson)))
    await waitFor(() => expect(addBtn.disabled).toBe(false))

    mocks.authnFinishRegister.mockClear()
    mocks.toastError.mockClear()
    create.mockRejectedValueOnce(new DOMException('User cancelled', 'NotAllowedError'))
    fireEvent.click(addBtn)
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(addBtn.disabled).toBe(false))
    expect(mocks.authnFinishRegister).not.toHaveBeenCalled()
    expect(mocks.toastError).not.toHaveBeenCalled()
  })
})

describe('ProfilePage: SSH public keys & account-switch guard', () => {
  it('renders keys, shows SFTP hint without Perm.FtpRead, validates add, deletes by id, and drops stale responses', async () => {
    const keyRow: SshPublicKey = { id: 7, title: 'work-mbp', fingerprint: 'SHA256:abc', added_time: '2026-12-01T10:00:00Z', last_used_time: '2026-12-02T08:30:00Z' }
    mocks.sshKeyList.mockResolvedValue(ok({ content: [keyRow], total: 1 }))

    const r1 = render(() => <ProfilePage />)
    expect(await screen.findByText('work-mbp')).toBeTruthy()
    expect(r1.container.textContent).toContain('SHA256:abc')
    expect(r1.container.textContent).toContain('2026-12-01')
    expect(r1.container.textContent).toContain('FTP/SFTP 读取权限')

    fireEvent.click(screen.getByRole('button', { name: '添加 SSH 公钥' }))
    const addDlg = await screen.findByRole('dialog')
    fireEvent.click(within(addDlg).getByRole('button', { name: '添加' }))
    expect((await within(addDlg).findByRole('alert')).textContent).toContain('不能为空')
    expect(mocks.sshKeyAdd).not.toHaveBeenCalled()

    fireEvent.input(within(addDlg).getByLabelText('标题'), { target: { value: 'home-pc' } })
    fireEvent.input(within(addDlg).getByLabelText('公钥内容'), { target: { value: 'ssh-ed25519 AAAA key@home' } })
    fireEvent.click(within(addDlg).getByRole('button', { name: '添加' }))
    await waitFor(() => expect(mocks.sshKeyAdd).toHaveBeenCalledWith('home-pc', 'ssh-ed25519 AAAA key@home'))

    fireEvent.click(within(screen.getByText('work-mbp').closest('li')!).getByRole('button', { name: '删除' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '删除' }))
    await waitFor(() => expect(mocks.sshKeyDelete).toHaveBeenCalledWith(7))
    r1.unmount()

    let resolveStale!: (v: unknown) => void
    mocks.sshKeyList.mockImplementationOnce(() => new Promise((r) => { resolveStale = r }))
    mocks.me = { ...baseUser(), permission: 1 << Perm.FtpRead }
    const r2 = render(() => <ProfilePage />)
    expect(r2.container.textContent).not.toContain('FTP/SFTP 读取权限')
    mocks.me = { ...baseUser(), id: 9, username: 'other' }
    resolveStale(ok({ content: [keyRow], total: 1 }))
    await Promise.resolve()
    expect(screen.queryByText('work-mbp')).toBeNull()
  })
})

describe('ProfilePage: SSO binding & unbinding', () => {
  it('enforces origin allowlist, popup/compat modes, ?sso_id= cleanup, and unbind confirmation', async () => {
    expect(acceptSsoBindMessage({ origin: 'https://evil.example', data: { sso_id: 'x' } }, ['http://localhost:3000'])).toBeNull()
    expect(acceptSsoBindMessage({ origin: 'https://sso.example', data: { sso_id: 'jwt-1' } }, ['https://sso.example'])).toBe('jwt-1')

    mocks.settings = { sso_login_enabled: 'false' }
    const r0 = render(() => <ProfilePage />)
    expect(screen.queryByRole('button', { name: '绑定 SSO 账号' })).toBeNull()
    r0.unmount()

    mocks.settings = { sso_login_enabled: 'true', sso_compatibility_mode: 'false', sso_postmessage_origin: 'https://sso.example.com' }
    const openUrl = vi.fn(), goUrl = vi.fn()
    const expectedUrl = `${appConfig.apiBase}/api/auth/sso?method=get_sso_id`
    const r1 = render(() => <ProfilePage openUrl={openUrl} goUrl={goUrl} />)
    fireEvent.click(screen.getByRole('button', { name: '绑定 SSO 账号' }))
    expect(openUrl).toHaveBeenCalledWith(expectedUrl)

    window.dispatchEvent(new MessageEvent('message', { origin: 'https://evil.example', data: { sso_id: 'bad' } }))
    await Promise.resolve()
    expect(mocks.meUpdate).not.toHaveBeenCalled()

    window.dispatchEvent(new MessageEvent('message', { origin: 'https://sso.example.com', data: { sso_id: 'jwt-proof' } }))
    await waitFor(() => expect(mocks.meUpdate).toHaveBeenCalledWith({ username: 'tester', password: '', sso_id: 'jwt-proof' }))
    await waitFor(() => expect(mocks.refreshMe).toHaveBeenCalledTimes(1))
    r1.unmount()

    mocks.meUpdate.mockClear()
    mocks.refreshMe.mockClear()
    mocks.settings = { sso_login_enabled: 'true', sso_compatibility_mode: 'true' }
    history.replaceState(null, '', '/@manage?sso_id=query-proof')
    initRouter('/')
    const r2 = render(() => <ProfilePage openUrl={openUrl} goUrl={goUrl} />)
    await waitFor(() => expect(loc().query.get('sso_id')).toBeNull())
    expect(loc().path).toBe('/@manage')
    await waitFor(() => expect(mocks.meUpdate).toHaveBeenCalledWith({ username: 'tester', password: '', sso_id: 'query-proof' }))
    fireEvent.click(screen.getByRole('button', { name: '绑定 SSO 账号' }))
    expect(goUrl).toHaveBeenCalledWith(expectedUrl)
    r2.unmount()

    mocks.meUpdate.mockClear()
    mocks.me = { ...baseUser(), sso_id: 'existing-sso' }
    render(() => <ProfilePage />)
    fireEvent.click(screen.getByRole('button', { name: '解绑' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '解绑' }))
    await waitFor(() => expect(mocks.meUpdate).toHaveBeenCalledWith({ username: 'tester', password: '', sso_id: '' }))
    await waitFor(() => expect(mocks.refreshMe).toHaveBeenCalled())
  })
})

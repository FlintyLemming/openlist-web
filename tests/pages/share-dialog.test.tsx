import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Share } from '~/api/share'
import type { Obj, User } from '~/api/types'
import { Perm } from '~/state/session'

const mocks = vi.hoisted(() => ({
  shareCreate: vi.fn(),
  userList: vi.fn(),
  copyText: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  me: { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false } as User | null,
  customIdPerm: false,
}))

vi.mock('~/api/share', async (orig) => ({ ...(await orig<object>()), shareCreate: (...a: unknown[]) => mocks.shareCreate(...a) }))
vi.mock('~/api/user', () => ({ userList: (...a: unknown[]) => mocks.userList(...a) }))
vi.mock('~/lib/copytext', () => ({ copyText: (...a: unknown[]) => mocks.copyText(...a) }))
vi.mock('~/ui/Toast', () => ({ toast: { success: (...a: unknown[]) => mocks.toastSuccess(...a), error: (...a: unknown[]) => mocks.toastError(...a) } }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => mocks.me,
  isAdmin: () => mocks.me?.role === 2,
  permBit: (p: Perm) => (p === Perm.CustomShareId ? mocks.customIdPerm : false),
}))

import { shareDialog } from '~/pages/files/dialogs/ShareDialog'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const F = (name: string): Obj => ({
  name, size: 100, is_dir: false, modified: '2026-12-01T00:00:00Z', created: '2026-12-01T00:00:00Z', sign: '', thumb: '', type: 0,
})
const makeShare = (over: Partial<Share> = {}): Share => ({
  id: 'VBmIstNM', expires: null, pwd: '', accessed: 0, max_accessed: 0, disabled: false,
  remark: '', readme: '', header: '', order_by: '', order_direction: '', extract_folder: '',
  files: ['/本地存储/文档/config.json'], creator: 'admin', creator_role: 2, ...over,
})

const okButton = () => screen.getByRole('button', { name: '确定' }) as HTMLButtonElement

async function closeAnyOpen() {
  const closeBtn = document.querySelector<HTMLButtonElement>('.dlg-head .icon-btn')
  if (closeBtn) fireEvent.click(closeBtn)
  await Promise.resolve()
  await Promise.resolve()
}

beforeAll(async () => {
  await import('~/pages/files/dialogs/ShareDialog')
})

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-01T00:00:00Z'), toFake: ['Date'] })
  mocks.me = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false }
  mocks.customIdPerm = false
  mocks.shareCreate.mockReset().mockResolvedValue(ok(makeShare()))
  mocks.userList.mockReset().mockResolvedValue(ok({
    content: [
      { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false },
      { id: 2, username: 'guest', base_path: '/', role: 1, permission: 0, disabled: true },
      { id: 3, username: 'tester', base_path: '/', role: 0, permission: 248, disabled: false },
      { id: 4, username: 'alice', base_path: '/alice', role: 0, permission: 1 << Perm.Share, disabled: false },
    ],
    total: 4,
  }))
  mocks.copyText.mockReset().mockResolvedValue(true)
  mocks.toastSuccess.mockReset()
  mocks.toastError.mockReset()
})

afterEach(async () => {
  vi.useRealTimers()
  await closeAnyOpen()
  cleanup()
  document.querySelectorAll('.scrim').forEach((el) => el.remove())
})

describe('ShareDialog', () => {
  it('lists what is shared', async () => {
    const p1 = shareDialog({ dir: '/本地存储/文档', objs: [F('a.txt'), F('b.txt')] })
    await screen.findByRole('dialog')
    expect(screen.getByText('a.txt')).toBeTruthy()
    expect(screen.getByText('b.txt')).toBeTruthy()
    expect(screen.queryByText(/等共/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(await p1).toBeNull()
    await Promise.resolve()

    const seven = Array.from({ length: 7 }, (_, i) => F(`file-${i + 1}.txt`))
    const p2 = shareDialog({ dir: '/本地存储/文档', objs: seven })
    await screen.findByRole('dialog')
    for (let i = 1; i <= 5; i++) expect(screen.getByText(`file-${i}.txt`)).toBeTruthy()
    expect(screen.queryByText('file-6.txt')).toBeNull()
    expect(screen.queryByText('file-7.txt')).toBeNull()
    expect(screen.getByText('…等共 7 项')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(await p2).toBeNull()
  })

  it('sends what the form says', async () => {
    const p = shareDialog({ dir: '/本地存储/文档', objs: [F('config.json')] })
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByLabelText('7 天'))
    fireEvent.input(screen.getByLabelText('提取码'), { target: { value: 'abc12' } })
    fireEvent.input(screen.getByLabelText('最大访问次数'), { target: { value: '3' } })
    fireEvent.input(screen.getByLabelText('备注'), { target: { value: '备注' } })
    fireEvent.click(okButton())

    await waitFor(() => expect(mocks.shareCreate).toHaveBeenCalledTimes(1))
    const arg = mocks.shareCreate.mock.calls[0]![0] as Record<string, unknown>
    expect(arg).toEqual({
      files: ['/本地存储/文档/config.json'],
      expires: '2026-12-08T00:00:00.000Z',
      pwd: 'abc12',
      max_accessed: 3,
      remark: '备注',
    })
    expect('id' in arg).toBe(false)

    fireEvent.click(await screen.findByRole('button', { name: '完成' }))
    expect(await p).toEqual(makeShare())
  })

  it('随机 fills a five-character code', async () => {
    const p = shareDialog({ dir: '/本地存储/文档', objs: [F('config.json')] })
    await screen.findByRole('dialog')
    const input = screen.getByLabelText('提取码') as HTMLInputElement
    expect(input.value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: '随机' }))
    expect(input.value).toMatch(/^[A-Za-z0-9]{5}$/)
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(await p).toBeNull()
  })

  it('custom ID only with the raw permission bit (the default admin lacks it), checked as typed', async () => {
    mocks.customIdPerm = false
    const p1 = shareDialog({ dir: '/本地存储/文档', objs: [F('config.json')] })
    await screen.findByRole('dialog')
    expect(screen.queryByLabelText('自定义 ID')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(await p1).toBeNull()
    await Promise.resolve()

    mocks.customIdPerm = true
    const p2 = shareDialog({ dir: '/本地存储/文档', objs: [F('config.json')] })
    await screen.findByRole('dialog')
    const idInput = screen.getByLabelText('自定义 ID') as HTMLInputElement
    fireEvent.input(idInput, { target: { value: 'a b' } })
    expect(screen.getByText('只能用字母、数字、下划线、连字符和汉字，最多 64 个字符')).toBeTruthy()
    expect(okButton().disabled).toBe(true)

    fireEvent.input(idInput, { target: { value: 'p2-自定义' } })
    expect(screen.queryByText('只能用字母、数字、下划线、连字符和汉字，最多 64 个字符')).toBeNull()
    expect(okButton().disabled).toBe(false)

    fireEvent.click(okButton())
    await waitFor(() => expect(mocks.shareCreate).toHaveBeenCalledTimes(1))
    expect(mocks.shareCreate.mock.calls[0]![0]).toMatchObject({ id: 'p2-自定义' })
    fireEvent.click(await screen.findByRole('button', { name: '完成' }))
    await p2
  })

  it('a custom expiry must lie ahead', async () => {
    const p = shareDialog({ dir: '/本地存储/文档', objs: [F('config.json')] })
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByLabelText('自定义'))
    const dt = document.querySelector<HTMLInputElement>('input[type="datetime-local"]')!
    expect(dt).toBeTruthy()
    expect(okButton().disabled).toBe(true)

    fireEvent.input(dt, { target: { value: '2026-11-30T23:59' } })
    expect(screen.getByText('请选择以后的时间')).toBeTruthy()
    expect(okButton().disabled).toBe(true)

    fireEvent.input(dt, { target: { value: '2027-01-02T03:04' } })
    expect(screen.queryByText('请选择以后的时间')).toBeNull()
    expect(okButton().disabled).toBe(false)

    fireEvent.click(okButton())
    await waitFor(() => expect(mocks.shareCreate).toHaveBeenCalledTimes(1))
    expect(mocks.shareCreate.mock.calls[0]![0]).toMatchObject({ expires: '2027-01-02T03:04:00.000Z' })
    fireEvent.click(await screen.findByRole('button', { name: '完成' }))
    await p
  })

  it('the result shows the link and the code and copies them as plain text', async () => {
    const created = makeShare({ id: 'VBmIstNM', pwd: 'abc12', expires: '2026-12-08T00:00:00.000Z' })
    mocks.shareCreate.mockResolvedValueOnce(ok(created))
    const p = shareDialog({ dir: '/本地存储/文档', objs: [F('config.json')] })
    await screen.findByRole('dialog')
    fireEvent.click(okButton())

    const linkInput = (await screen.findByDisplayValue('http://localhost:3000/@s/VBmIstNM')) as HTMLInputElement
    expect(linkInput.readOnly).toBe(true)
    expect(screen.getByText('abc12')).toBeTruthy()
    expect(screen.getByText('有效期至 2026-12-08 00:00')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '复制链接' }))
    await waitFor(() =>
      expect(mocks.copyText).toHaveBeenCalledWith('链接：http://localhost:3000/@s/VBmIstNM\n提取码：abc12'),
    )
    expect(mocks.toastSuccess).toHaveBeenCalledWith('已复制到剪贴板')

    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    expect(await p).toEqual(created)
  })

  it('a refused share keeps the dialog open with the backend’s words', async () => {
    mocks.shareCreate.mockResolvedValueOnce({ code: 403, message: 'permission denied', data: null })
    const p = shareDialog({ dir: '/本地存储/文档', objs: [F('config.json')] })
    await screen.findByRole('dialog')
    fireEvent.click(okButton())

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('permission denied')
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(okButton().disabled).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(await p).toBeNull()
  })

  it('copies a single line when there is no access code and respects user base_path', async () => {
    mocks.me = { id: 2, username: 'u', base_path: '/home/u', role: 0, permission: 1 << 14, disabled: false }
    mocks.shareCreate.mockResolvedValueOnce(ok(makeShare({ id: 'NoPwd123', pwd: '', expires: null })))
    const p = shareDialog({ dir: '/docs', objs: [F('notes.md')] })
    await screen.findByRole('dialog')
    fireEvent.click(okButton())

    await screen.findByDisplayValue('http://localhost:3000/@s/NoPwd123')
    expect(mocks.shareCreate).toHaveBeenCalledWith({
      files: ['/home/u/docs/notes.md'],
      expires: null,
      pwd: '',
      max_accessed: 0,
      remark: '',
    })

    mocks.copyText.mockResolvedValueOnce(true)
    fireEvent.click(screen.getByRole('button', { name: '复制链接' }))
    await waitFor(() => expect(mocks.copyText).toHaveBeenCalledWith('链接：http://localhost:3000/@s/NoPwd123'))
    expect(mocks.toastSuccess).toHaveBeenCalledWith('已复制到剪贴板')

    mocks.copyText.mockResolvedValueOnce(false)
    fireEvent.click(screen.getByRole('button', { name: '复制链接' }))
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('无法写入剪贴板'))

    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    expect(await p).toMatchObject({ id: 'NoPwd123' })
  })

  it('pressing Enter while custom ID is invalid does not submit', async () => {
    mocks.customIdPerm = true
    const p = shareDialog({ dir: '/本地存储/文档', objs: [F('config.json')] })
    await screen.findByRole('dialog')
    const idInput = screen.getByLabelText('自定义 ID') as HTMLInputElement
    fireEvent.input(idInput, { target: { value: 'bad id' } })
    fireEvent.keyDown(idInput, { key: 'Enter' })
    await Promise.resolve()
    expect(mocks.shareCreate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(await p).toBeNull()
  })

  it('lets an admin create a share on behalf of another user, unlocks custom ID without bit 15, and flags users lacking share perm', async () => {
    mocks.customIdPerm = false
    const p = shareDialog({ dir: '/本地存储/文档', objs: [F('config.json')] })
    await screen.findByRole('dialog')

    const creatorSelect = (await screen.findByLabelText('创建者')) as HTMLSelectElement
    await waitFor(() => expect(creatorSelect.options.length).toBeGreaterThan(1))
    const labels = [...creatorSelect.options].map((o) => o.textContent)
    expect(labels[0]).toBe('当前用户')
    expect(labels.some((l) => l?.includes('tester') && l.includes('无分享权限'))).toBe(true)
    expect(labels.some((l) => l === 'alice')).toBe(true)
    expect(screen.queryByLabelText('自定义 ID')).toBeNull()

    fireEvent.change(creatorSelect, { target: { value: 'tester' } })
    const idInput = (await screen.findByLabelText('自定义 ID')) as HTMLInputElement
    fireEvent.input(idInput, { target: { value: 'p3-代建' } })
    fireEvent.click(okButton())

    await waitFor(() => expect(mocks.shareCreate).toHaveBeenCalledTimes(1))
    expect(mocks.shareCreate.mock.calls[0]![0]).toMatchObject({ creator: 'tester', id: 'p3-代建' })
    fireEvent.click(await screen.findByRole('button', { name: '完成' }))
    await p
  })

  it('hides the creator selector and does not fetch users for non-admins', async () => {
    mocks.me = { id: 4, username: 'alice', base_path: '/alice', role: 0, permission: 1 << Perm.Share, disabled: false }
    const p = shareDialog({ dir: '/docs', objs: [F('notes.md')] })
    await screen.findByRole('dialog')
    expect(screen.queryByLabelText('创建者')).toBeNull()
    expect(mocks.userList).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(await p).toBeNull()
  })
})

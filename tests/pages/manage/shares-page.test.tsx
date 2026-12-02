import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Share } from '~/api/share'
import type { User } from '~/api/types'
import { setLocale } from '~/i18n'
import { ensureManageDict } from '~/pages/manage/i18n'
import { Perm } from '~/state/session'

const mocks = vi.hoisted(() => ({
  shareList: vi.fn(), shareCreate: vi.fn(), shareUpdate: vi.fn(),
  shareEnable: vi.fn(), shareDisable: vi.fn(), shareDelete: vi.fn(),
  userList: vi.fn(), pickServerFolder: vi.fn(), copyText: vi.fn(),
  toastSuccess: vi.fn(), toastError: vi.fn(),
  me: { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false } as User | null,
}))

vi.mock('~/api/share', async (orig) => ({
  ...(await orig<object>()),
  shareList: (...a: unknown[]) => mocks.shareList(...a), shareCreate: (...a: unknown[]) => mocks.shareCreate(...a),
  shareUpdate: (...a: unknown[]) => mocks.shareUpdate(...a), shareEnable: (...a: unknown[]) => mocks.shareEnable(...a),
  shareDisable: (...a: unknown[]) => mocks.shareDisable(...a), shareDelete: (...a: unknown[]) => mocks.shareDelete(...a),
}))
vi.mock('~/api/user', () => ({ userList: (...a: unknown[]) => mocks.userList(...a) }))
vi.mock('~/pages/manage/path', async (orig) => ({ ...(await orig<object>()), pickServerFolder: (...a: unknown[]) => mocks.pickServerFolder(...a) }))
vi.mock('~/lib/copytext', () => ({ copyText: (...a: unknown[]) => mocks.copyText(...a) }))
vi.mock('~/ui/Toast', () => ({
  toast: { success: (...a: unknown[]) => mocks.toastSuccess(...a), error: (...a: unknown[]) => mocks.toastError(...a) },
}))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => mocks.me,
  isAdmin: () => mocks.me?.role === 2,
  permBit: (p: Perm) => !!mocks.me && (((mocks.me.permission >> p) & 1) === 1),
  account: () => (mocks.me ? `${mocks.me.id}\n${mocks.me.username}\n${mocks.me.base_path}` : ''),
}))

import SharesPage from '~/pages/manage/shares/SharesPage'
import { deriveShareStatus } from '~/pages/manage/shares/status'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })

const makeShare = (over: Partial<Share> = {}): Share => ({
  id: 's1', expires: null, pwd: '', accessed: 0, max_accessed: 0, disabled: false,
  remark: '', readme: '', header: '', order_by: '', order_direction: '', extract_folder: '',
  files: ['/docs/a.txt'], creator: 'admin', creator_role: 2, ...over,
})

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureManageDict('zh-CN')
})

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-02T00:00:00Z'), toFake: ['Date'] })
  mocks.me = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false }
  mocks.shareList.mockReset().mockResolvedValue(ok({ content: [], total: 0 }))
  mocks.shareCreate.mockReset().mockResolvedValue(ok(makeShare({ id: 'new1' })))
  mocks.shareUpdate.mockReset().mockResolvedValue(ok(makeShare()))
  mocks.shareEnable.mockReset().mockResolvedValue(ok(null))
  mocks.shareDisable.mockReset().mockResolvedValue(ok(null))
  mocks.shareDelete.mockReset().mockResolvedValue(ok(null))
  mocks.userList.mockReset().mockResolvedValue(
    ok({
      content: [
        { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false },
        { id: 3, username: 'tester', base_path: '/t', role: 0, permission: 248, disabled: false },
        { id: 4, username: 'alice', base_path: '/a', role: 0, permission: 1 << Perm.Share, disabled: false },
      ],
      total: 3,
    }),
  )
  mocks.pickServerFolder.mockReset().mockResolvedValue('/picked/dir')
  mocks.copyText.mockReset().mockResolvedValue(true)
  mocks.toastSuccess.mockReset()
  mocks.toastError.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
  cleanup()
  document.querySelectorAll('.scrim').forEach((el) => el.remove())
})

describe('deriveShareStatus', () => {
  const now = new Date('2026-12-02T00:00:00Z')
  const who = { username: 'admin', canShare: true }

  it('derives all 6 statuses accurately', () => {
    expect(deriveShareStatus(makeShare({ disabled: true }), now, who)).toBe('disabled')
    expect(deriveShareStatus(makeShare({ expires: '2026-12-01T23:59:59Z' }), now, who)).toBe('expired')
    expect(deriveShareStatus(makeShare({ max_accessed: 3, accessed: 3 }), now, who)).toBe('limit')
    expect(deriveShareStatus(makeShare({ files: [] }), now, who)).toBe('empty')
    expect(deriveShareStatus(makeShare({ creator: 'admin' }), now, { username: 'admin', canShare: false })).toBe('no_perm')
    expect(deriveShareStatus(makeShare({ expires: '2026-12-09T00:00:00Z', max_accessed: 5, accessed: 2 }), now, who)).toBe('ok')
    expect(deriveShareStatus(makeShare({ expires: '0001-01-01T00:00:00Z' }), now, who)).toBe('ok')
    expect(deriveShareStatus(makeShare({ creator: 'other' }), now, { username: 'admin', canShare: false })).toBe('ok')
  })
})

describe('SharesPage', () => {
  it('renders share table with link, files summary, expiry, code, accesses, status, remark, and admin-only creator column', async () => {
    mocks.shareList.mockResolvedValueOnce(
      ok({
        content: [
          makeShare({
            id: 'abc123',
            files: ['/dir/report.pdf', '/dir/notes.txt', '/dir/img.png'],
            expires: '2026-12-08T12:30:00Z',
            pwd: 'xyz99',
            accessed: 2,
            max_accessed: 10,
            remark: '季度报告',
            creator: 'tester',
          }),
        ],
        total: 1,
      }),
    )

    const r1 = render(() => <SharesPage />)
    const link = (await screen.findByRole('link', { name: 'abc123' })) as HTMLAnchorElement
    expect(link.getAttribute('href')).toBe('/@s/abc123')
    expect(screen.getByText('report.pdf 等 3 个')).toBeTruthy()
    expect(screen.getByText('2026-12-08 12:30')).toBeTruthy()
    expect(screen.getByText('xyz99')).toBeTruthy()
    expect(screen.getByText('2 / 10')).toBeTruthy()
    expect(screen.getByText('有效')).toBeTruthy()
    expect(screen.getByText('季度报告')).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: '创建者' })).toBeTruthy()
    expect(screen.getByText('tester')).toBeTruthy()
    r1.unmount()

    mocks.me = { id: 4, username: 'alice', base_path: '/a', role: 0, permission: 1 << Perm.Share, disabled: false }
    mocks.shareList.mockResolvedValueOnce(ok({ content: [makeShare({ id: 'u1', creator: 'alice' })], total: 1 }))
    render(() => <SharesPage />)
    await screen.findByRole('link', { name: 'u1' })
    expect(screen.queryByRole('columnheader', { name: '创建者' })).toBeNull()
  })

  it('copies share text, toggles enable/disable, and deletes after danger confirmation', async () => {
    const active = makeShare({ id: 's-on', pwd: 'p1', disabled: false })
    const off = makeShare({ id: 's-off', disabled: true })
    mocks.shareList.mockResolvedValue(ok({ content: [active, off], total: 2 }))

    render(() => <SharesPage />)
    await screen.findByRole('link', { name: 's-on' })

    const rowOn = screen.getByRole('link', { name: 's-on' }).closest('tr')!
    const rowOff = screen.getByRole('link', { name: 's-off' }).closest('tr')!

    fireEvent.click(within(rowOn).getByRole('button', { name: '复制链接' }))
    await waitFor(() => expect(mocks.copyText).toHaveBeenCalledWith('链接：http://localhost:3000/@s/s-on\n提取码：p1'))
    expect(mocks.toastSuccess).toHaveBeenCalledWith('已复制到剪贴板')

    fireEvent.click(within(rowOn).getByRole('button', { name: '停用' }))
    await waitFor(() => expect(mocks.shareDisable).toHaveBeenCalledWith('s-on'))

    fireEvent.click(within(rowOff).getByRole('button', { name: '启用' }))
    await waitFor(() => expect(mocks.shareEnable).toHaveBeenCalledWith('s-off'))

    fireEvent.click(within(rowOn).getByRole('button', { name: '删除' }))
    const dlg = await screen.findByRole('dialog')
    fireEvent.click(within(dlg).getByRole('button', { name: '删除' }))
    await waitFor(() => expect(mocks.shareDelete).toHaveBeenCalledWith('s-on'))
  })

  it('preserves all original Share fields in edit mode, supports file add/remove/folder picker, admin creator change, and strict bit 15 new_id', async () => {
    const full = makeShare({
      id: 'edit1',
      expires: '2026-12-20T08:00:00Z',
      pwd: 'pw1',
      accessed: 7,
      max_accessed: 20,
      disabled: true,
      remark: 'old',
      readme: '# keep me',
      header: 'keep header',
      order_by: 'size',
      order_direction: 'desc',
      extract_folder: 'back',
      files: ['/a/one.txt', '/a/two.txt'],
      creator: 'admin',
    })
    mocks.shareList.mockResolvedValue(ok({ content: [full], total: 1 }))

    // Admin WITHOUT bit 15: new_id must stay hidden even in edit mode
    render(() => <SharesPage />)
    await screen.findByRole('link', { name: 'edit1' })
    fireEvent.click(screen.getByRole('button', { name: '编辑' }))
    let dlg = await screen.findByRole('dialog')
    expect(within(dlg).queryByLabelText('新 ID')).toBeNull()

    // Edit remark, remove second file, pick a folder, change creator to tester
    fireEvent.input(within(dlg).getByLabelText('备注'), { target: { value: 'updated' } })
    const removeBtns = within(dlg).getAllByRole('button', { name: '移除路径' })
    fireEvent.click(removeBtns[1]!)
    fireEvent.click(within(dlg).getByRole('button', { name: '选择文件夹' }))
    await waitFor(() => expect(mocks.pickServerFolder).toHaveBeenCalledWith({ title: '选择文件夹', initial: '/', base: '/' }))

    const creatorSel = (await within(dlg).findByLabelText('创建者')) as HTMLSelectElement
    await waitFor(() => expect([...creatorSel.options].some((o) => o.value === 'tester')).toBe(true))
    fireEvent.change(creatorSel, { target: { value: 'tester' } })

    fireEvent.click(within(dlg).getByRole('button', { name: '确定' }))
    await waitFor(() => expect(mocks.shareUpdate).toHaveBeenCalledTimes(1))
    expect(mocks.shareUpdate.mock.calls[0]![0]).toEqual({
      id: 'edit1',
      expires: '2026-12-20T08:00:00Z',
      pwd: 'pw1',
      accessed: 7,
      max_accessed: 20,
      disabled: true,
      remark: 'updated',
      readme: '# keep me',
      header: 'keep header',
      order_by: 'size',
      order_direction: 'desc',
      extract_folder: 'back',
      files: ['/a/one.txt', '/picked/dir'],
      creator: 'tester',
    })
    expect('new_id' in (mocks.shareUpdate.mock.calls[0]![0] as Record<string, unknown>)).toBe(false)

    // Now grant bit 15: new_id appears and validates validShareId
    mocks.me = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff | (1 << Perm.CustomShareId), disabled: false }
    mocks.shareUpdate.mockClear()
    fireEvent.click(screen.getByRole('button', { name: '编辑' }))
    dlg = await screen.findByRole('dialog')
    const newIdInput = within(dlg).getByLabelText('新 ID') as HTMLInputElement
    const okBtn = within(dlg).getByRole('button', { name: '确定' }) as HTMLButtonElement

    fireEvent.input(newIdInput, { target: { value: 'bad id' } })
    expect(okBtn.disabled).toBe(true)

    fireEvent.input(newIdInput, { target: { value: 'good-id' } })
    expect(okBtn.disabled).toBe(false)
    fireEvent.click(okBtn)
    await waitFor(() => expect(mocks.shareUpdate).toHaveBeenCalledTimes(1))
    expect(mocks.shareUpdate.mock.calls[0]![0]).toMatchObject({ id: 'edit1', new_id: 'good-id' })
  })

  it('creates a new share from the toolbar button, supports adding path rows and admin on-behalf custom ID, and refreshes the list', async () => {
    mocks.shareList.mockResolvedValue(ok({ content: [], total: 0 }))
    render(() => <SharesPage />)
    await waitFor(() => expect(mocks.shareList).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: '新建分享' }))
    const dlg = await screen.findByRole('dialog')
    const firstInput = within(dlg).getByLabelText('文件路径') as HTMLInputElement
    fireEvent.input(firstInput, { target: { value: '/docs/manual.pdf' } })
    fireEvent.click(within(dlg).getByRole('button', { name: '添加路径' }))
    const pathInputs = within(dlg).getAllByLabelText('文件路径') as HTMLInputElement[]
    fireEvent.input(pathInputs[1]!, { target: { value: '/docs/extra.txt' } })

    expect(within(dlg).queryByLabelText('自定义 ID')).toBeNull()
    const creatorSel = (await within(dlg).findByLabelText('创建者')) as HTMLSelectElement
    await waitFor(() => expect([...creatorSel.options].some((o) => o.value === 'tester')).toBe(true))
    fireEvent.change(creatorSel, { target: { value: 'tester' } })
    fireEvent.input(await within(dlg).findByLabelText('自定义 ID'), { target: { value: 'p3-new-id' } })
    fireEvent.input(within(dlg).getByLabelText('备注'), { target: { value: 'new note' } })
    fireEvent.click(within(dlg).getByRole('button', { name: '确定' }))

    await waitFor(() => expect(mocks.shareCreate).toHaveBeenCalledTimes(1))
    expect(mocks.shareCreate.mock.calls[0]![0]).toMatchObject({
      files: ['/docs/manual.pdf', '/docs/extra.txt'],
      creator: 'tester',
      id: 'p3-new-id',
      remark: 'new note',
    })
    await waitFor(() => expect(mocks.shareList).toHaveBeenCalledTimes(2))
  })

  it('handles shares with null files without throwing in table or edit dialog', async () => {
    mocks.shareList.mockResolvedValueOnce(
      ok({ content: [makeShare({ id: 'null-f', files: null as unknown as string[] })], total: 1 }),
    )

    render(() => <SharesPage />)
    await screen.findByRole('link', { name: 'null-f' })
    const row = screen.getByRole('link', { name: 'null-f' }).closest('tr')!
    expect(within(row).getByText('无文件')).toBeTruthy()

    fireEvent.click(within(row).getByRole('button', { name: '编辑' }))
    const dlg = await screen.findByRole('dialog')
    const pathInput = within(dlg).getByLabelText('文件路径') as HTMLInputElement
    expect(pathInput.value).toBe('')
    expect((within(dlg).getByRole('button', { name: '确定' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

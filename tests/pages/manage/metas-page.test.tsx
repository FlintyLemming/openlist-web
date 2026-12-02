import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Meta } from '~/api/meta'
import type { User } from '~/api/types'
import { setLocale } from '~/i18n'
import { ensureManageDict } from '~/pages/manage/i18n'

const mocks = vi.hoisted(() => ({
  metaList: vi.fn(),
  metaCreate: vi.fn(),
  metaUpdate: vi.fn(),
  metaDelete: vi.fn(),
  userList: vi.fn(),
  pickFolder: vi.fn(),
  invalidateTree: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))

const [mockMe, setMockMe] = createSignal<User | null>({
  id: 1,
  username: 'admin',
  base_path: '/',
  role: 2,
  permission: 0x71ff,
  disabled: false,
})

vi.mock('~/api/meta', async (orig) => ({
  ...(await orig<object>()),
  metaList: (...a: unknown[]) => mocks.metaList(...a),
  metaCreate: (...a: unknown[]) => mocks.metaCreate(...a),
  metaUpdate: (...a: unknown[]) => mocks.metaUpdate(...a),
  metaDelete: (...a: unknown[]) => mocks.metaDelete(...a),
}))
vi.mock('~/api/user', () => ({
  userList: (...a: unknown[]) => mocks.userList(...a),
}))
vi.mock('~/ui/FolderPicker', () => ({
  pickFolder: (...a: unknown[]) => mocks.pickFolder(...a),
}))
vi.mock('~/state/files', async (orig) => {
  const actual = await orig<typeof import('~/state/files')>()
  return {
    ...actual,
    dir: {
      ...actual.dir,
      invalidateTree: (...a: unknown[]) => mocks.invalidateTree(...a),
    },
  }
})
vi.mock('~/ui/Toast', () => ({
  toast: {
    success: (...a: unknown[]) => mocks.toastSuccess(...a),
    error: (...a: unknown[]) => mocks.toastError(...a),
  },
}))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => mockMe(),
  isAdmin: () => mockMe()?.role === 2,
  account: () => {
    const u = mockMe()
    return u ? `${u.id}\n${u.username}\n${u.base_path}` : ''
  },
}))

import MetasPage from '~/pages/manage/metas/MetasPage'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })

const makeMeta = (over: Partial<Meta> = {}): Meta => ({
  id: 1,
  path: '/local/secret',
  read_users: [],
  read_users_sub: false,
  write_users: [],
  write_users_sub: false,
  password: '',
  p_sub: false,
  write: false,
  w_sub: false,
  hide: '',
  h_sub: false,
  readme: '',
  r_sub: false,
  header: '',
  header_sub: false,
  ...over,
})

const seedUsers: User[] = [
  { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false },
  { id: 2, username: 'guest', base_path: '/', role: 1, permission: 0, disabled: true },
  { id: 3, username: 'tester', base_path: '/t', role: 0, permission: 248, disabled: false },
  { id: 4, username: 'alice', base_path: '/a', role: 0, permission: 0, disabled: false },
]

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureManageDict('zh-CN')
})

beforeEach(() => {
  setMockMe({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false })
  mocks.metaList.mockReset().mockResolvedValue(ok({ content: [], total: 0 }))
  mocks.metaCreate.mockReset().mockResolvedValue(ok(null))
  mocks.metaUpdate.mockReset().mockResolvedValue(ok(null))
  mocks.metaDelete.mockReset().mockResolvedValue(ok(null))
  mocks.userList.mockReset().mockResolvedValue(ok({ content: seedUsers, total: seedUsers.length }))
  mocks.pickFolder.mockReset().mockResolvedValue('/docs')
  mocks.invalidateTree.mockReset()
  mocks.toastSuccess.mockReset()
  mocks.toastError.mockReset()
})

afterEach(() => {
  cleanup()
  document.querySelectorAll('.scrim').forEach((el) => el.remove())
})

describe('MetasPage', () => {
  it('renders table columns with password/sub badge, write, hide count, docs, and username mapping with #id fallback', async () => {
    mocks.metaList.mockResolvedValueOnce(
      ok({
        content: [
          makeMeta({
            id: 10,
            path: '/local/locked',
            password: 'pw1',
            p_sub: true,
            write: true,
            w_sub: true,
            hide: '^\\.tmp$\n^\\.git$',
            h_sub: true,
            header: 'Top',
            header_sub: true,
            readme: '# Docs',
            r_sub: false,
            read_users: [3, 99],
            read_users_sub: true,
            write_users: [4],
            write_users_sub: false,
          }),
          makeMeta({ id: 11, path: '/local/plain' }),
        ],
        total: 2,
      }),
    )

    render(() => <MetasPage />)
    await screen.findByText('/local/locked')
    expect(mocks.metaList).toHaveBeenCalledTimes(1)
    expect(mocks.userList).toHaveBeenCalledTimes(1)

    const lockedRow = screen.getByText('/local/locked').closest('tr')!
    expect(within(lockedRow).getByText('有')).toBeTruthy()
    expect(within(lockedRow).getAllByText('含子目录').length).toBeGreaterThanOrEqual(4)
    expect(within(lockedRow).getByText('是')).toBeTruthy()
    expect(within(lockedRow).getByText('2 条')).toBeTruthy()
    expect(within(lockedRow).getByText('顶部说明')).toBeTruthy()
    expect(within(lockedRow).getByText('底部说明')).toBeTruthy()
    expect(within(lockedRow).getByText(/tester, #99/)).toBeTruthy()
    expect(within(lockedRow).getByText(/alice/)).toBeTruthy()

    const plainRow = screen.getByText('/local/plain').closest('tr')!
    expect(within(plainRow).getByText('否')).toBeTruthy()
    expect(within(plainRow).getAllByText('无').length).toBeGreaterThanOrEqual(4)
  })

  it('creates meta with 7 sub-directory toggles, base_path-mapped folder picker, number[] users, and dir.invalidateTree', async () => {
    setMockMe({ id: 1, username: 'admin', base_path: '/team', role: 2, permission: 0x71ff, disabled: false })
    render(() => <MetasPage />)
    await waitFor(() => expect(mocks.metaList).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: '新建元信息' }))
    const dlg = await screen.findByRole('dialog')
    expect(dlg.style.width).toBe('600px')

    // Path picker converts '/docs' under admin base_path '/team' to '/team/docs'
    fireEvent.click(within(dlg).getByRole('button', { name: '浏览…' }))
    await waitFor(() => expect(mocks.pickFolder).toHaveBeenCalledWith({ title: '选择目录', initial: '/' }))
    const pathInput = within(dlg).getByLabelText('路径') as HTMLInputElement
    await waitFor(() => expect(pathInput.value).toBe('/team/docs'))

    // All 7 sections have their own "应用到子目录" checkbox
    const subBoxes = within(dlg).getAllByRole('checkbox', { name: '应用到子目录' })
    expect(subBoxes).toHaveLength(7)

    const pwdSec = within(dlg).getByRole('group', { name: '密码' })
    fireEvent.input(within(pwdSec).getByLabelText('密码'), { target: { value: 's3cr3t' } })
    fireEvent.click(within(pwdSec).getByRole('checkbox', { name: '应用到子目录' }))

    const writeSec = within(dlg).getByRole('group', { name: '写入' })
    fireEvent.click(within(writeSec).getByRole('switch', { name: '允许写入' }))
    fireEvent.click(within(writeSec).getByRole('checkbox', { name: '应用到子目录' }))

    const hideSec = within(dlg).getByRole('group', { name: '隐藏规则' })
    fireEvent.input(within(hideSec).getByLabelText('隐藏规则'), { target: { value: '^\\.env$' } })
    fireEvent.click(within(hideSec).getByRole('checkbox', { name: '应用到子目录' }))

    const headerSec = within(dlg).getByRole('group', { name: '顶部说明（Header）' })
    fireEvent.input(within(headerSec).getByLabelText('顶部说明（Header）'), { target: { value: 'Notice' } })
    fireEvent.click(within(headerSec).getByRole('checkbox', { name: '应用到子目录' }))

    const readmeSec = within(dlg).getByRole('group', { name: '底部说明（Readme）' })
    fireEvent.input(within(readmeSec).getByLabelText('底部说明（Readme）'), { target: { value: '# Readme' } })
    fireEvent.click(within(readmeSec).getByRole('checkbox', { name: '应用到子目录' }))

    const readSec = within(dlg).getByRole('group', { name: '可读用户' })
    fireEvent.click(within(readSec).getByRole('checkbox', { name: 'tester' }))
    fireEvent.click(within(readSec).getByRole('checkbox', { name: 'alice' }))
    fireEvent.click(within(readSec).getByRole('checkbox', { name: '应用到子目录' }))

    const writeUsersSec = within(dlg).getByRole('group', { name: '可写用户' })
    fireEvent.click(within(writeUsersSec).getByRole('checkbox', { name: 'admin' }))
    fireEvent.click(within(writeUsersSec).getByRole('checkbox', { name: '应用到子目录' }))

    fireEvent.click(within(dlg).getByRole('button', { name: '保存' }))
    await waitFor(() => expect(mocks.metaCreate).toHaveBeenCalledTimes(1))
    expect(mocks.metaCreate).toHaveBeenCalledWith({
      id: 0,
      path: '/team/docs',
      password: 's3cr3t',
      p_sub: true,
      write: true,
      w_sub: true,
      hide: '^\\.env$',
      h_sub: true,
      header: 'Notice',
      header_sub: true,
      readme: '# Readme',
      r_sub: true,
      read_users: [3, 4],
      read_users_sub: true,
      write_users: [1],
      write_users_sub: true,
    })
    expect(mocks.invalidateTree).toHaveBeenCalledWith('/')
    await waitFor(() => expect(mocks.metaList).toHaveBeenCalledTimes(2))
  })

  it('shows raw 400 regex error in edit dialog, then submits updated 16-field Meta and invalidates dir tree', async () => {
    const existing = makeMeta({ id: 8, path: '/local/docs', password: 'old', read_users: [3, 99] })
    mocks.metaList.mockResolvedValue(ok({ content: [existing], total: 1 }))
    mocks.metaUpdate
      .mockResolvedValueOnce({ code: 400, message: '[ is illegal: error parsing regexp: missing closing ]', data: null })
      .mockResolvedValueOnce(ok(null))

    render(() => <MetasPage />)
    await screen.findByText('/local/docs')

    fireEvent.click(screen.getByRole('button', { name: '编辑' }))
    const dlg = await screen.findByRole('dialog')

    const hideInput = within(dlg).getByLabelText('隐藏规则') as HTMLTextAreaElement
    fireEvent.input(hideInput, { target: { value: '[' } })
    fireEvent.click(within(dlg).getByRole('button', { name: '保存' }))

    const alert = await within(dlg).findByRole('alert')
    expect(alert.textContent).toContain('[ is illegal: error parsing regexp: missing closing ]')
    expect(mocks.invalidateTree).not.toHaveBeenCalled()

    fireEvent.input(hideInput, { target: { value: '^\\.tmp$' } })
    fireEvent.click(within(dlg).getByRole('button', { name: '保存' }))

    await waitFor(() => expect(mocks.metaUpdate).toHaveBeenCalledTimes(2))
    expect(mocks.metaUpdate.mock.calls[1]![0]).toEqual({
      ...existing,
      hide: '^\\.tmp$',
    })
    expect(mocks.invalidateTree).toHaveBeenCalledWith('/')
  })

  it('deletes meta after danger confirmation, calls dir.invalidateTree, and guards stale account loads', async () => {
    let resolveFirst!: (v: ReturnType<typeof ok<{ content: Meta[]; total: number }>>) => void
    mocks.metaList
      .mockImplementationOnce(() => new Promise((r) => { resolveFirst = r }))
      .mockResolvedValue(ok({ content: [makeMeta({ id: 12, path: '/local/del' })], total: 1 }))

    render(() => <MetasPage />)
    // Switch account before first load resolves -> stale response must be ignored
    setMockMe({ id: 9, username: 'admin2', base_path: '/', role: 2, permission: 0x71ff, disabled: false })
    await screen.findByText('/local/del')
    resolveFirst(ok({ content: [makeMeta({ id: 99, path: '/stale/path' })], total: 1 }))
    await Promise.resolve()
    expect(screen.queryByText('/stale/path')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '删除' }))
    const dlg = await screen.findByRole('dialog')
    const delBtn = within(dlg).getByRole('button', { name: '删除' })
    expect(delBtn.classList.contains('danger')).toBe(true)
    fireEvent.click(delBtn)

    await waitFor(() => expect(mocks.metaDelete).toHaveBeenCalledWith(12))
    expect(mocks.invalidateTree).toHaveBeenCalledWith('/')
  })
})

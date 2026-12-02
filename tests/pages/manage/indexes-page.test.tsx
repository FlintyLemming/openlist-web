import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SettingItem } from '~/api/admin'
import type { IndexProgress } from '~/api/index'
import type { User } from '~/api/types'

const mocks = vi.hoisted(() => ({
  settingList: vi.fn(), settingSave: vi.fn(), settingDefault: vi.fn(), settingDelete: vi.fn(),
  refreshPublicSettings: vi.fn(), indexProgress: vi.fn(), indexBuild: vi.fn(), indexUpdate: vi.fn(),
  indexStop: vi.fn(), indexClear: vi.fn(), pickFolder: vi.fn(),
  toastSuccess: vi.fn(), toastError: vi.fn(), toastInfo: vi.fn(), pollAllowed: true,
}))

const [mockMe, setMockMe] = createSignal<User | null>({
  id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false,
})

vi.mock('~/api/admin', async (orig) => ({
  ...(await orig<object>()),
  settingList: (...a: unknown[]) => mocks.settingList(...a), settingSave: (...a: unknown[]) => mocks.settingSave(...a),
  settingDefault: (...a: unknown[]) => mocks.settingDefault(...a), settingDelete: (...a: unknown[]) => mocks.settingDelete(...a),
}))
vi.mock('~/api/index', () => ({
  indexProgress: (...a: unknown[]) => mocks.indexProgress(...a), indexBuild: (...a: unknown[]) => mocks.indexBuild(...a),
  indexUpdate: (...a: unknown[]) => mocks.indexUpdate(...a), indexStop: (...a: unknown[]) => mocks.indexStop(...a),
  indexClear: (...a: unknown[]) => mocks.indexClear(...a),
}))
vi.mock('~/ui/FolderPicker', () => ({ pickFolder: (...a: unknown[]) => mocks.pickFolder(...a) }))
vi.mock('~/ui/Toast', () => ({
  toast: { success: (...a: unknown[]) => mocks.toastSuccess(...a), error: (...a: unknown[]) => mocks.toastError(...a), info: (...a: unknown[]) => mocks.toastInfo(...a) },
}))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => mockMe(), isAdmin: () => mockMe()?.role === 2, isGuest: () => mockMe()?.role === 1,
  account: () => { const u = mockMe(); return u ? `${u.id}\n${u.username}\n${u.base_path}` : '' },
  refreshPublicSettings: (...a: unknown[]) => mocks.refreshPublicSettings(...a),
}))
vi.mock('~/state/tasks', async (orig) => ({ ...(await orig<object>()), pollAllowed: () => mocks.pollAllowed }))

import { setLocale } from '~/i18n'
import { setDirtyGuard } from '~/pages/manage/context'
import { ensureManageDict } from '~/pages/manage/i18n'
import IndexesPage from '~/pages/manage/indexes/IndexesPage'
import { ensureSettingDict } from '~/pages/manage/settings/dict'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const notFound = () => ({ code: 404, message: 'search not available', data: null as IndexProgress | null })
const group6: SettingItem[] = [
  { key: 'search_index', value: 'none', help: '', type: 'select', options: 'none,database,bleve', group: 6, flag: 0, index: 0 },
  { key: 'auto_update_index', value: 'false', help: '', type: 'bool', options: '', group: 6, flag: 0, index: 1 },
  { key: 'ignore_paths', value: '', help: '', type: 'text', options: '', group: 6, flag: 0, index: 2 },
  { key: 'max_index_depth', value: '20', help: '', type: 'number', options: '', group: 6, flag: 0, index: 3 },
]
const flush = async (n = 6) => { for (let i = 0; i < n; i++) await Promise.resolve() }
const btn = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureManageDict('zh-CN')
  await ensureSettingDict('zh-CN')
})

beforeEach(() => {
  mocks.pollAllowed = true
  setMockMe({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false })
  mocks.settingList.mockReset().mockResolvedValue(ok(group6))
  mocks.settingSave.mockReset().mockResolvedValue(ok(null))
  mocks.settingDefault.mockReset().mockResolvedValue(ok(group6))
  mocks.settingDelete.mockReset().mockResolvedValue(ok(null))
  mocks.refreshPublicSettings.mockReset().mockResolvedValue(true)
  mocks.indexProgress.mockReset().mockResolvedValue(ok<IndexProgress>({ obj_count: 0, is_done: true, last_done_time: null, error: '' }))
  mocks.indexBuild.mockReset().mockResolvedValue(ok(null))
  mocks.indexUpdate.mockReset().mockResolvedValue(ok(null))
  mocks.indexStop.mockReset().mockResolvedValue(ok(null))
  mocks.indexClear.mockReset().mockResolvedValue(ok(null))
  mocks.pickFolder.mockReset().mockResolvedValue('/docs')
  mocks.toastSuccess.mockReset()
  mocks.toastError.mockReset()
  mocks.toastInfo.mockReset()
  setDirtyGuard(null)
})

afterEach(() => {
  vi.useRealTimers()
  cleanup()
  setDirtyGuard(null)
  document.querySelectorAll('.scrim').forEach((el) => el.remove())
})

describe('IndexesPage', () => {
  it('renders SettingForm group 6 and reloads indexProgress after saving settings', async () => {
    mocks.indexProgress
      .mockResolvedValueOnce(notFound())
      .mockResolvedValueOnce(ok<IndexProgress>({ obj_count: 0, is_done: true, last_done_time: null, error: '' }))

    render(() => <IndexesPage />)
    await waitFor(() => expect(mocks.settingList).toHaveBeenCalledWith(6))
    const engineSelect = (await screen.findByLabelText('搜索引擎')) as HTMLSelectElement
    expect(screen.getByRole('switch', { name: '自动更新索引' })).toBeTruthy()
    expect(screen.getByLabelText('忽略索引的路径')).toBeTruthy()
    expect(screen.getByLabelText('最大索引深度')).toBeTruthy()
    expect(screen.getByText(/尚未启用搜索索引/)).toBeTruthy()

    fireEvent.change(engineSelect, { target: { value: 'database' } })
    fireEvent.click(btn('保存更改'))

    await waitFor(() => expect(mocks.settingSave).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(mocks.indexProgress).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByText(/尚未启用搜索索引/)).toBeNull())
    expect(btn('构建索引').disabled).toBe(false)
  })

  it('handles 404 search-not-available silently: shows banner, disables all 4 actions, no error toast, no 2s polling', async () => {
    vi.useFakeTimers()
    mocks.indexProgress.mockResolvedValue(notFound())

    render(() => <IndexesPage />)
    await flush()

    expect(screen.getByText(/尚未启用搜索索引/)).toBeTruthy()
    expect(btn('构建索引').disabled).toBe(true)
    expect(btn('更新索引').disabled).toBe(true)
    expect(btn('停止').disabled).toBe(true)
    expect(btn('清空索引').disabled).toBe(true)
    expect(mocks.toastError).not.toHaveBeenCalled()
    expect(mocks.indexProgress).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(10_000)
    expect(mocks.indexProgress).toHaveBeenCalledTimes(1)
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it('enters building immediately after Build, skips 0ms poll, polls every 2s without aria-live, and stops on is_done', async () => {
    vi.useFakeTimers()
    mocks.indexProgress
      .mockResolvedValueOnce(ok<IndexProgress>({ obj_count: 0, is_done: true, last_done_time: null, error: '' }))
      .mockResolvedValueOnce(ok<IndexProgress>({ obj_count: 42, is_done: false, last_done_time: null, error: '' }))
      .mockResolvedValueOnce(ok<IndexProgress>({ obj_count: 128, is_done: true, last_done_time: '2026-12-02T05:30:00Z', error: 'walk failed on /bad' }))

    const { container } = render(() => <IndexesPage />)
    await flush()

    expect(btn('构建索引').disabled).toBe(false)
    expect(btn('停止').disabled).toBe(true)
    await vi.advanceTimersByTimeAsync(6000)
    expect(mocks.indexProgress).toHaveBeenCalledTimes(1)

    fireEvent.click(btn('构建索引'))
    await flush()
    expect(mocks.indexBuild).toHaveBeenCalledTimes(1)
    expect(mocks.indexProgress).toHaveBeenCalledTimes(1)
    expect(btn('停止').disabled).toBe(false)
    expect(btn('构建索引').disabled).toBe(true)
    expect(btn('清空索引').disabled).toBe(true)

    await vi.advanceTimersByTimeAsync(1999)
    expect(mocks.indexProgress).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await flush()
    expect(mocks.indexProgress).toHaveBeenCalledTimes(2)
    expect(screen.getByText('42').classList.contains('mg-num')).toBe(true)

    const sec = container.querySelector('.mg-idx-sec')!
    expect(sec.querySelector('[aria-live]')).toBeNull()
    expect(sec.querySelector('.mg-idx-stats [role="status"], .mg-idx-stats [role="alert"]')).toBeNull()

    await vi.advanceTimersByTimeAsync(2000)
    await flush()
    expect(mocks.indexProgress).toHaveBeenCalledTimes(3)
    expect(screen.getByText('128')).toBeTruthy()
    expect(screen.getByText('2026-12-02 05:30')).toBeTruthy()
    expect(screen.getByText('walk failed on /bad')).toBeTruthy()
    expect(btn('停止').disabled).toBe(true)

    await vi.advanceTimersByTimeAsync(10_000)
    expect(mocks.indexProgress).toHaveBeenCalledTimes(3)
  })

  it('stops polling on 404 or unmount, respects pollAllowed, aborts in-flight signal, and ignores stale account responses', async () => {
    vi.useFakeTimers()
    mocks.indexProgress
      .mockResolvedValueOnce(ok<IndexProgress>({ obj_count: 5, is_done: false, last_done_time: null, error: '' }))
      .mockResolvedValueOnce(notFound())

    const r1 = render(() => <IndexesPage />)
    await flush()
    mocks.pollAllowed = false
    await vi.advanceTimersByTimeAsync(4000)
    expect(mocks.indexProgress).toHaveBeenCalledTimes(1)

    mocks.pollAllowed = true
    await vi.advanceTimersByTimeAsync(2000)
    await flush()
    expect(mocks.indexProgress).toHaveBeenCalledTimes(2)
    expect(screen.getByText(/尚未启用搜索索引/)).toBeTruthy()
    expect(mocks.toastError).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(mocks.indexProgress).toHaveBeenCalledTimes(2)
    r1.unmount()

    // Unmount aborts in-flight signal & stops polling
    mocks.indexProgress.mockReset()
    let inflightSig: AbortSignal | undefined
    mocks.indexProgress
      .mockResolvedValueOnce(ok<IndexProgress>({ obj_count: 9, is_done: false, last_done_time: null, error: '' }))
      .mockImplementationOnce((sig?: AbortSignal) => { inflightSig = sig; return new Promise(() => {}) })
    const r2 = render(() => <IndexesPage />)
    await flush()
    await vi.advanceTimersByTimeAsync(2000)
    expect(inflightSig?.aborted).toBe(false)
    r2.unmount()
    expect(inflightSig?.aborted).toBe(true)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(mocks.indexProgress).toHaveBeenCalledTimes(2)

    // Account change discards stale async result
    mocks.indexProgress.mockReset()
    let resolveStale!: (v: ReturnType<typeof ok<IndexProgress>>) => void
    mocks.indexProgress
      .mockImplementationOnce(() => new Promise((res) => { resolveStale = res }))
      .mockResolvedValueOnce(ok<IndexProgress>({ obj_count: 77, is_done: true, last_done_time: null, error: '' }))
    render(() => <IndexesPage />)
    setMockMe({ id: 9, username: 'admin2', base_path: '/', role: 2, permission: 0x71ff, disabled: false })
    await flush()
    expect(screen.getByText('77')).toBeTruthy()
    resolveStale(ok<IndexProgress>({ obj_count: 999, is_done: true, last_done_time: null, error: '' }))
    await flush()
    expect(screen.queryByText('999')).toBeNull()
  })

  it('supports incremental update with base_path folder picker, enters building immediately, and waits 2s before polling', async () => {
    vi.useFakeTimers()
    setMockMe({ id: 1, username: 'admin', base_path: '/team', role: 2, permission: 0x71ff, disabled: false })
    mocks.indexProgress
      .mockResolvedValueOnce(ok<IndexProgress>({ obj_count: 10, is_done: true, last_done_time: '2026-12-02T01:00:00Z', error: '' }))
      .mockResolvedValueOnce(ok<IndexProgress>({ obj_count: 12, is_done: true, last_done_time: '2026-12-02T02:00:00Z', error: '' }))

    render(() => <IndexesPage />)
    await flush()
    expect(mocks.indexProgress).toHaveBeenCalledTimes(1)

    const pathsInput = screen.getByLabelText('更新路径') as HTMLTextAreaElement
    fireEvent.input(pathsInput, { target: { value: '/team/a' } })
    fireEvent.click(btn('选择文件夹'))
    await flush()
    expect(mocks.pickFolder).toHaveBeenCalledWith({ title: '选择文件夹', initial: '/a' })
    expect(pathsInput.value).toBe('/team/a\n/team/docs')

    fireEvent.input(screen.getByLabelText('最大深度'), { target: { value: '5' } })
    fireEvent.click(btn('更新索引'))
    await flush()
    expect(mocks.indexUpdate).toHaveBeenCalledWith(['/team/a', '/team/docs'], 5)
    expect(btn('停止').disabled).toBe(false)
    expect(btn('清空索引').disabled).toBe(true)
    expect(mocks.indexProgress).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(1999)
    expect(mocks.indexProgress).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await flush()
    expect(mocks.indexProgress).toHaveBeenCalledTimes(2)
    expect(screen.getByText('2026-12-02 02:00')).toBeTruthy()
    expect(btn('停止').disabled).toBe(true)
  })

  it('enables Stop only while building and requires danger confirmation before Clear', async () => {
    const r1 = render(() => <IndexesPage />)
    await waitFor(() => expect(mocks.indexProgress).toHaveBeenCalledTimes(1))
    expect(btn('停止').disabled).toBe(true)

    fireEvent.click(btn('清空索引'))
    const dlg1 = await screen.findByRole('dialog')
    expect(within(dlg1).getByRole('button', { name: '清空索引' }).classList.contains('danger')).toBe(true)
    fireEvent.click(within(dlg1).getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(mocks.indexClear).not.toHaveBeenCalled()

    fireEvent.click(btn('清空索引'))
    const dlg2 = await screen.findByRole('dialog')
    fireEvent.click(within(dlg2).getByRole('button', { name: '清空索引' }))
    await waitFor(() => expect(mocks.indexClear).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(mocks.indexProgress).toHaveBeenCalledTimes(2))
    r1.unmount()

    mocks.indexProgress.mockReset().mockResolvedValue(ok<IndexProgress>({ obj_count: 10, is_done: false, last_done_time: null, error: '' }))
    render(() => <IndexesPage />)
    await waitFor(() => expect(btn('停止').disabled).toBe(false))
    fireEvent.click(btn('停止'))
    await waitFor(() => expect(mocks.indexStop).toHaveBeenCalledTimes(1))
  })
})

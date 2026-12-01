import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { createStore } from 'solid-js/store'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TaskInfo, TaskType } from '~/api/task'
import type { User } from '~/api/types'
import type { UploadItem } from '~/state/uploads'

const [upState, setUpState] = createStore<{ items: UploadItem[] }>({ items: [] })

const mockState = vi.hoisted(() => ({
  taskList: vi.fn(),
  taskActSome: vi.fn(),
  taskClear: vi.fn(),
  copyText: vi.fn(),
  queueRetry: vi.fn(),
  queueCancel: vi.fn(),
  queueRemove: vi.fn(),
  queueClearFinished: vi.fn(),
  onReadTail: null as (() => void) | null,
  me: { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false } as User | null,
  admin: true,
  account: '1\nadmin\n/',
  guest: false,
  relogin: false,
}))

vi.mock('~/api/task', async (orig) => ({
  ...(await orig<object>()),
  taskList: (...a: unknown[]) => mockState.taskList(...a),
  taskActSome: (...a: unknown[]) => mockState.taskActSome(...a),
  taskClear: (...a: unknown[]) => mockState.taskClear(...a),
}))
vi.mock('~/lib/copytext', () => ({
  copyText: (...a: unknown[]) => mockState.copyText(...a),
}))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => mockState.me,
  isAdmin: () => mockState.admin,
  account: () => mockState.account,
  isGuest: () => mockState.guest,
  relogin: () => mockState.relogin,
}))
vi.mock('~/state/uploads', async (orig) => {
  const m = await orig<typeof import('~/state/uploads')>()
  return {
    ...m,
    uploadQueue: {
      ...m.uploadQueue,
      uploads: () =>
        mockState.onReadTail
          ? new Proxy(upState.items, {
              get(t, k, r) {
                if (k === '4999') mockState.onReadTail?.()
                return Reflect.get(t, k, r)
              },
            })
          : upState.items,
      activeCount: () => upState.items.filter((i) => m.isActive(i.status)).length,
      retry: (...a: unknown[]) => mockState.queueRetry(...a),
      cancel: (...a: unknown[]) => mockState.queueCancel(...a),
      remove: (...a: unknown[]) => mockState.queueRemove(...a),
      clearFinished: (...a: unknown[]) => mockState.queueClearFinished(...a),
    },
  }
})
vi.mock('~/pages/transfer/rows', async (orig) => {
  const m = await orig<typeof import('~/pages/transfer/rows')>()
  return { ...m, withLocal: vi.fn(m.withLocal) }
})

import { initRouter, loc } from '~/state/router'
import { tasks } from '~/state/tasks'
import { closeMenu } from '~/ui/Menu'
import * as rowsMod from '~/pages/transfer/rows'
import TransferPage from '~/pages/transfer/TransferPage'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const mk = (id: string, state: number, name: string, x: Partial<TaskInfo> = {}): TaskInfo => ({
  id,
  name,
  creator: 'admin',
  creator_role: 2,
  state,
  status: '',
  progress: 0,
  start_time: '2026-12-01T10:00:00Z',
  end_time: null,
  total_bytes: 0,
  error: '',
  ...x,
})
const U1 = '0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0'

function serveDefault() {
  const undone: Partial<Record<TaskType, TaskInfo[]>> = {
    offline_download: [
      mk('d1', 1, 'download https://releases.ubuntu.com/24.04/ubuntu-24.04.1-desktop-amd64.iso to (/本地存储/下载)', {
        progress: 42,
        total_bytes: 6120000000,
      }),
    ],
    copy: [mk('c1', 5, 'copy [/本地存储](/a.txt) to [/本地存储](/b)', { error: 'retrying' })],
  }
  const done: Partial<Record<TaskType, TaskInfo[]>> = {
    offline_download: [
      mk('d3', 7, 'download https://example.com/files/archive.zip to (/本地存储/下载)', {
        error: '404 Not Found',
        end_time: '2026-12-01T10:02:00Z',
      }),
      mk('d4', 2, 'download https://h/debian-12.8.0-amd64-netinst.iso to (/本地存储/下载)', {
        progress: 0,
        total_bytes: 661651456,
        start_time: '2026-12-01T10:00:00Z',
        end_time: '2026-12-01T10:10:42Z',
      }),
    ],
  }
  mockState.taskList.mockImplementation(async (type: TaskType, which: 'undone' | 'done') =>
    ok((which === 'undone' ? undone[type] : done[type]) ?? []),
  )
}

const dataRows = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('.tt-row')]
const rowOf = (c: HTMLElement, text: string) => {
  const r = dataRows(c).find((el) => el.textContent?.includes(text))
  expect(r, `row ${text}`).toBeTruthy()
  return r!
}
const tickRow = (row: HTMLElement) => fireEvent.click(row.querySelector<HTMLInputElement>('.ck')!)
const barBtn = (name: string) => {
  const tb = screen.getByRole('toolbar', { name: '传输工具栏' })
  const b = [...tb.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent?.trim() === name)
  expect(b, `toolbar button ${name}`).toBeTruthy()
  return b!
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-01T10:00:00Z') })
  history.replaceState(null, '', '/@transfer')
  initRouter('/')
  mockState.me = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false }
  mockState.admin = true
  mockState.account = '1\nadmin\n/'
  mockState.guest = false
  mockState.relogin = false
  mockState.taskList.mockReset()
  mockState.taskActSome.mockReset().mockResolvedValue(ok({}))
  mockState.taskClear.mockReset().mockResolvedValue(ok(null))
  mockState.copyText.mockReset().mockResolvedValue(true)
  mockState.queueRetry.mockReset()
  mockState.queueCancel.mockReset()
  mockState.queueRemove.mockReset()
  mockState.queueClearFinished.mockReset()
  mockState.onReadTail = null
  setUpState('items', [])
  tasks.reset()
  serveDefault()
})

afterEach(() => {
  closeMenu()
  cleanup()
  document.querySelectorAll('.scrim, .toasts').forEach((el) => el.remove())
  tasks.reset()
  vi.useRealTimers()
})

describe('TransferPage actions, keyboard, context menu and local uploads', () => {
  it('toolbar buttons stay greyed until rows are ticked, then follow what the ticked rows allow', async () => {
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    expect([barBtn('重试').disabled, barBtn('取消').disabled, barBtn('删除').disabled]).toEqual([true, true, true])

    tickRow(rowOf(container, 'archive.zip'))
    expect([barBtn('重试').disabled, barBtn('取消').disabled, barBtn('删除').disabled]).toEqual([false, true, false])

    tickRow(rowOf(container, 'ubuntu-24.04.1-desktop-amd64.iso'))
    expect([barBtn('重试').disabled, barBtn('取消').disabled, barBtn('删除').disabled]).toEqual([false, false, false])
  })

  it('删除 asks first with a red button, deletes only finished tasks and reloads the lists', async () => {
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)

    tickRow(rowOf(container, 'archive.zip'))
    tickRow(rowOf(container, 'ubuntu-24.04.1-desktop-amd64.iso'))
    mockState.taskList.mockClear()

    fireEvent.click(barBtn('删除'))
    const dlg = screen.getByRole('dialog')
    const okBtn = dlg.querySelector<HTMLButtonElement>('.dlg-foot .btn.danger')!
    expect(okBtn).toBeTruthy()
    fireEvent.click(okBtn)
    await vi.advanceTimersByTimeAsync(0)

    expect(mockState.taskActSome).toHaveBeenCalledWith('offline_download', 'delete', ['d3'])
    expect(mockState.taskList).toHaveBeenCalledWith('offline_download', 'undone')
    expect(mockState.taskList).toHaveBeenCalledWith('offline_download', 'done')
    expect(document.body.textContent).toContain('1 个任务不适用，已跳过')
  })

  it('failed rows carry the buttons that can act on them', async () => {
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)

    const d3 = rowOf(container, 'archive.zip')
    const d3Btns = [...d3.querySelectorAll<HTMLButtonElement>('.tt-acts button')]
    expect(d3Btns.map((b) => b.textContent?.trim())).toEqual(['重试', '复制链接', '删除'])
    expect(d3Btns[0]!.classList.contains('primary')).toBe(true)
    fireEvent.click(d3Btns[1]!)
    await vi.advanceTimersByTimeAsync(0)
    expect(mockState.copyText).toHaveBeenCalledWith('https://example.com/files/archive.zip')

    const c1 = rowOf(container, 'a.txt')
    const c1Btns = [...c1.querySelectorAll<HTMLButtonElement>('.tt-acts button')]
    expect(c1Btns.map((b) => b.textContent?.trim())).toEqual(['取消'])
    expect(c1Btns[0]!.classList.contains('primary')).toBe(true)
  })

  it('清除已完成 ▾ offers three clears; an admin is asked first', async () => {
    render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)

    fireEvent.click(barBtn('清除已完成'))
    const menu = screen.getByRole('menu')
    expect([...menu.querySelectorAll('[role="menuitem"]')].map((el) => el.textContent?.trim())).toEqual([
      '清除已完成',
      '重试全部失败',
      '清除全部已结束（含失败）',
    ])

    fireEvent.click(screen.getByRole('menuitem', { name: '清除已完成' }))
    const dlg1 = screen.getByRole('dialog')
    expect(dlg1.textContent).toContain('这会清除所有用户在「全部」里的任务记录（文件不受影响）')
    const dangerBtn = dlg1.querySelector<HTMLButtonElement>('.dlg-foot .btn.danger')!
    expect(dangerBtn).toBeTruthy()
    fireEvent.click(dangerBtn)
    await vi.advanceTimersByTimeAsync(0)
    expect(mockState.taskClear).toHaveBeenCalledWith('offline_download', 'clear_succeeded')

    mockState.taskClear.mockClear()
    fireEvent.click(barBtn('清除已完成'))
    fireEvent.click(screen.getByRole('menuitem', { name: '重试全部失败' }))
    const dlg2 = screen.getByRole('dialog')
    expect(dlg2.textContent).toContain('这会重试所有用户在「全部」里失败的任务')
    expect(dlg2.querySelector('.dlg-foot .btn.danger')).toBeNull()
    fireEvent.click(dlg2.querySelector<HTMLButtonElement>('.dlg-foot .btn.primary')!)
    await vi.advanceTimersByTimeAsync(0)
    expect(mockState.taskClear).toHaveBeenCalledWith('offline_download', 'retry_failed')

    cleanup()
    mockState.admin = false
    mockState.taskClear.mockClear()
    render(() => <TransferPage sub="copy" />)
    await vi.advanceTimersByTimeAsync(0)
    fireEvent.click(barBtn('清除已完成'))
    fireEvent.click(screen.getByRole('menuitem', { name: '清除已完成' }))
    await vi.advanceTimersByTimeAsync(0)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(mockState.taskClear).toHaveBeenCalledWith('copy', 'clear_succeeded')
  })

  it('keyboard', async () => {
    mockState.taskList.mockImplementation(async (type: TaskType, which: 'undone' | 'done') => {
      if (type === 'offline_download_transfer' && which === 'undone') {
        return ok([
          mk('m1', 1, `transfer [](/tmp/aria2/${U1}/剧/E01.mkv) to [/本地存储](/下载/剧)`),
          mk('m2', 1, `transfer [](/tmp/aria2/${U1}/剧/E02.mkv) to [/本地存储](/下载/剧)`),
        ])
      }
      if (type === 'offline_download' && which === 'done') {
        return ok([
          mk('d3', 7, 'download https://example.com/files/archive.zip to (/本地存储/下载)', { error: '404' }),
          mk('d4', 2, 'download https://h/debian.iso to (/本地存储/下载)'),
        ])
      }
      return ok([])
    })

    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)

    const grid = container.querySelector<HTMLElement>('[role="grid"]')!
    grid.focus()

    // ↓ lands on first row (the group)
    fireEvent.keyDown(grid, { key: 'ArrowDown' })
    expect(dataRows(container)[0]!.getAttribute('aria-selected')).toBe('true')
    // → expands group, ← collapses group
    fireEvent.keyDown(grid, { key: 'ArrowRight' })
    expect(dataRows(container)).toHaveLength(5)
    fireEvent.keyDown(grid, { key: 'ArrowLeft' })
    expect(dataRows(container)).toHaveLength(3)

    // Space toggles cursor row
    fireEvent.keyDown(grid, { key: ' ' })
    expect(dataRows(container)[0]!.getAttribute('aria-selected')).toBe('false')
    fireEvent.keyDown(grid, { key: ' ' })
    expect(dataRows(container)[0]!.getAttribute('aria-selected')).toBe('true')

    // Ctrl+A selects all, Esc clears
    fireEvent.keyDown(grid, { key: 'a', ctrlKey: true })
    expect(dataRows(container).every((r) => r.getAttribute('aria-selected') === 'true')).toBe(true)
    fireEvent.keyDown(grid, { key: 'Escape' })
    expect(dataRows(container).every((r) => r.getAttribute('aria-selected') === 'false')).toBe(true)

    // Move to d3 (index 1) and press Delete → confirm dialog opens
    fireEvent.keyDown(grid, { key: 'ArrowDown' })
    expect(dataRows(container)[1]!.textContent).toContain('archive.zip')
    fireEvent.keyDown(grid, { key: 'Delete' })
    const dlg = screen.getByRole('dialog')
    expect(dlg).toBeTruthy()
    fireEvent.click(dlg.querySelector<HTMLButtonElement>('.dlg-foot .btn:not(.danger)')!)
    await vi.advanceTimersByTimeAsync(0)

    // Move to d4 (index 2, done with dest path) and press Enter → navigates to /本地存储/下载
    fireEvent.keyDown(grid, { key: 'ArrowDown' })
    expect(dataRows(container)[2]!.textContent).toContain('debian.iso')
    fireEvent.keyDown(grid, { key: 'Enter' })
    expect(loc().path).toBe('/本地存储/下载')
  })

  it('right-click a row: the actions that apply', async () => {
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)

    fireEvent.contextMenu(rowOf(container, 'archive.zip'))
    const menu = screen.getByRole('menu')
    expect([...menu.querySelectorAll('[role="menuitem"]')].map((el) => el.textContent?.trim())).toEqual([
      '重试',
      '复制链接',
      '删除',
      '打开保存位置',
    ])
  })

  it('local uploads show in 上传 with their state, and 取消 cancels', async () => {
    setUpState('items', [
      { id: 'up1', name: 'video.mp4', relPath: 'video.mp4', dir: '/本地存储', size: 1048576, status: 'uploading', progress: 50, speed: 1024 },
    ])
    const { container } = render(() => <TransferPage sub="upload" />)
    await vi.advanceTimersByTimeAsync(0)

    const r = rowOf(container, 'video.mp4')
    expect(r.textContent).toContain('上传中')
    expect(r.textContent).toContain('50%')
    expect(r.textContent).toContain('0.5 / 1 MB')

    tickRow(r)
    fireEvent.click(barBtn('取消'))
    await vi.advanceTimersByTimeAsync(0)
    expect(mockState.queueCancel).toHaveBeenCalledWith('up1')
  })

  it('a progress tick does not rebuild the rows', async () => {
    setUpState('items', [
      { id: 'up1', name: 'big.bin', relPath: 'big.bin', dir: '/本地存储', size: 1048576, status: 'uploading', progress: 20, speed: 1024 },
    ])
    const { container } = render(() => <TransferPage sub="upload" />)
    await vi.advanceTimersByTimeAsync(0)

    const spy = vi.mocked(rowsMod.withLocal)
    const before = spy.mock.calls.length
    expect(rowOf(container, 'big.bin').textContent).toContain('20%')

    setUpState('items', 0, 'progress', 75)
    expect(spy.mock.calls.length).toBe(before)
    expect(rowOf(container, 'big.bin').textContent).toContain('75%')
  })

  it('totalSpeed stays O(1) on progress ticks even with 5 000 queued local uploads', async () => {
    const many: UploadItem[] = Array.from({ length: 5000 }, (_, i) => ({
      id: `up${i}`,
      name: `f${i}.bin`,
      relPath: `f${i}.bin`,
      dir: '/本地存储',
      size: 1048576,
      status: i === 0 ? 'uploading' : 'pending',
      progress: i === 0 ? 10 : 0,
      speed: i === 0 ? 1024 : 0,
    }))
    let tailReads = 0
    mockState.onReadTail = () => tailReads++
    setUpState('items', many)
    const { container } = render(() => <TransferPage sub="upload" />)
    await vi.advanceTimersByTimeAsync(0)
    expect(container.querySelector('.stat')!.textContent).toContain('1 KB/s')

    const spy = vi.mocked(rowsMod.withLocal)
    const before = spy.mock.calls.length
    tailReads = 0
    setUpState('items', 0, { progress: 60, speed: 2048 })
    expect(tailReads).toBe(0)
    expect(spy.mock.calls.length).toBe(before)
    expect(container.querySelector('.stat')!.textContent).toContain('2 KB/s')
  })
})

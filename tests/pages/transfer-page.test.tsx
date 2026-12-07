import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TaskInfo, TaskType } from '~/api/task'
import type { User } from '~/api/types'

const mockState = vi.hoisted(() => ({
  taskList: vi.fn(),
  me: { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false } as User | null,
  admin: true,
  account: '1\nadmin\n/',
  guest: false,
  relogin: false,
}))

vi.mock('~/api/task', async (orig) => ({
  ...(await orig<object>()),
  taskList: (...a: unknown[]) => mockState.taskList(...a),
}))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => mockState.me,
  isAdmin: () => mockState.admin,
  account: () => mockState.account,
  isGuest: () => mockState.guest,
  relogin: () => mockState.relogin,
}))

import { initRouter } from '~/state/router'
import { tasks } from '~/state/tasks'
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

function makeFixture(d1Progress = 42) {
  const undone: Partial<Record<TaskType, TaskInfo[]>> = {
    offline_download: [
      mk('d1', 1, 'download https://releases.ubuntu.com/24.04/ubuntu-24.04.1-desktop-amd64.iso to (/本地存储/下载)', {
        progress: d1Progress,
        total_bytes: 6120000000,
      }),
      mk('d2', 0, 'download magnet:?xt=urn:btih:9f3c&dn=Big.Buck.Bunny.2160p to (/本地存储/下载)', {
        start_time: null,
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
    decompress: [
      mk('x1', 7, 'decompress [/本地存储](/Extras.zip)[/] to [/本地存储](/sub) with password <S3cr3t>', {
        error: 'wrong password',
        end_time: '2026-12-01T10:01:00Z',
      }),
    ],
  }
  return { undone, done }
}

function serve(data: { undone: Partial<Record<TaskType, TaskInfo[]>>; done: Partial<Record<TaskType, TaskInfo[]>> }) {
  mockState.taskList.mockImplementation(async (type: TaskType, which: 'undone' | 'done') =>
    ok((which === 'undone' ? data.undone[type] : data.done[type]) ?? []),
  )
}

function dataRows(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('.tt-row')]
}

function rowByText(container: HTMLElement, text: string): HTMLElement {
  const r = dataRows(container).find((el) => el.textContent?.includes(text))
  expect(r, `row containing ${text}`).toBeTruthy()
  return r!
}

function cellsOf(row: HTMLElement): string[] {
  return [...row.querySelectorAll('[role="gridcell"]')].map((c) => c.textContent?.trim() ?? '')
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
  tasks.reset()
  serve(makeFixture())
})

afterEach(() => {
  cleanup()
  tasks.reset()
  vi.useRealTimers()
})

describe('TransferPage', () => {
  it('shows the categories with their in-progress counts', async () => {
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    const nav = container.querySelector('.tr-side')!
    const itemText = (label: string) => [...nav.querySelectorAll('a')].find((a) => a.textContent?.includes(label))!
    expect(itemText('全部').querySelector('.n')?.textContent).toBe('2')
    expect(itemText('离线下载').querySelector('.n')?.textContent).toBe('2')
    expect(itemText('上传').querySelector('.n')).toBeNull()
    expect(itemText('复制 / 移动').querySelector('.n')).toBeNull()
    expect(itemText('解压').querySelector('.n')).toBeNull()
  })

  it('lists the rows with status, progress, speed, size and destination', async () => {
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)

    const d1 = rowByText(container, 'ubuntu-24.04.1-desktop-amd64.iso')
    expect(cellsOf(d1).slice(1, 8)).toEqual([
      'ubuntu-24.04.1-desktop-amd64.iso',
      '下载中',
      '42%',
      '—',
      '—',
      '2.4 / 5.7 GB',
      '本地存储/下载',
    ])

    const d2 = rowByText(container, 'Big.Buck.Bunny.2160p')
    expect(cellsOf(d2).slice(1, 7)).toEqual(['Big.Buck.Bunny.2160p', '等待中', '—', '—', '—', '—'])

    const d4 = rowByText(container, 'debian-12.8.0-amd64-netinst.iso')
    expect(cellsOf(d4).slice(1, 8)).toEqual([
      'debian-12.8.0-amd64-netinst.iso',
      '已完成',
      '100%',
      '—',
      '10:42',
      '631 MB',
      '本地存储/下载',
    ])
    expect(d4.querySelector('a')?.textContent).toBe('本地存储/下载')

    const d3 = rowByText(container, 'archive.zip')
    expect(cellsOf(d3)[2]).toBe('失败')
    const errEl = d3.querySelector<HTMLElement>('.tt-err')!
    expect(errEl.textContent).toBe('404 Not Found')
    expect(errEl.title).toBe('404 Not Found')
  })

  it('measures speed between polls', async () => {
    const data = makeFixture(42)
    serve(data)
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)

    data.undone.offline_download![0] = { ...data.undone.offline_download![0]!, progress: 52 }
    await vi.advanceTimersByTimeAsync(2000)

    const d1 = rowByText(container, 'ubuntu-24.04.1-desktop-amd64.iso')
    expect(cellsOf(d1)[4]).toBe('291.8 MB/s')
    expect(cellsOf(d1)[5]).toBe('10 秒')
  })

  it('fetches done lists on entry and on every filter switch, and filters', async () => {
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    expect(mockState.taskList.mock.calls.filter((c) => c[1] === 'done').length).toBeGreaterThanOrEqual(7)

    const group = screen.getByRole('group', { name: '任务筛选' })
    const buttons = [...group.querySelectorAll('button')].map((b) => b.textContent?.trim())
    expect(buttons).toEqual(['全部6', '进行中2', '失败3', '已完成1'])

    mockState.taskList.mockClear()
    fireEvent.click(screen.getByRole('button', { name: '失败3' }))
    await vi.advanceTimersByTimeAsync(0)
    expect(mockState.taskList.mock.calls.some((c) => c[1] === 'done')).toBe(true)
    expect(dataRows(container)).toHaveLength(3)
    expect(dataRows(container).map((r) => r.textContent)).toEqual([
      expect.stringContaining('a.txt'),
      expect.stringContaining('archive.zip'),
      expect.stringContaining('Extras.zip'),
    ])
  })

  it('polls the category every 2 seconds and stops when unmounted', async () => {
    const { unmount } = render(() => <TransferPage sub="copy" />)
    await vi.advanceTimersByTimeAsync(0)
    mockState.taskList.mockClear()
    await vi.advanceTimersByTimeAsync(4000)
    expect(mockState.taskList.mock.calls.filter((c) => c[0] === 'copy' && c[1] === 'undone')).toHaveLength(2)
    unmount()
    mockState.taskList.mockClear()
    await vi.advanceTimersByTimeAsync(6000)
    expect(mockState.taskList).not.toHaveBeenCalled()
  })

  it('shows 创建者 to admins only', async () => {
    const r1 = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    expect(screen.getByRole('columnheader', { name: '创建者' })).toBeTruthy()
    r1.unmount()

    mockState.admin = false
    mockState.me = { id: 3, username: 'tester', base_path: '/', role: 0, permission: 248, disabled: false }
    render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    expect(screen.queryByRole('columnheader', { name: '创建者' })).toBeNull()
  })

  it('never renders the decompress password', async () => {
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    expect(container.innerHTML).not.toContain('S3cr3t')
  })

  it('expands a transfer group with its arrow', async () => {
    serve({
      undone: {
        offline_download_transfer: [
          mk('m1', 1, `transfer [](/tmp/aria2/${U1}/某剧 第一季/E01.mkv) to [/本地存储](/下载/某剧 第一季)`, {
            progress: 50,
            total_bytes: 2000,
          }),
        ],
      },
      done: {
        offline_download_transfer: [
          mk('m2', 2, `transfer [](/tmp/aria2/${U1}/某剧 第一季/E02.mkv) to [/本地存储](/下载/某剧 第一季)`, {
            progress: 0,
            total_bytes: 1000,
          }),
        ],
      },
    })
    const { container } = render(() => <TransferPage sub="offline" />)
    await vi.advanceTimersByTimeAsync(0)
    expect(dataRows(container)).toHaveLength(1)
    const toggle = container.querySelector<HTMLButtonElement>('.tt-exp')!
    fireEvent.click(toggle)
    expect(dataRows(container)).toHaveLength(3)
    expect(dataRows(container)[1]!.classList.contains('sub')).toBe(true)
    expect(dataRows(container)[1]!.textContent).toContain('E01.mkv')
    fireEvent.click(toggle)
    expect(dataRows(container)).toHaveLength(1)
  })

  it('the status bar counts the category on screen', async () => {
    const r1 = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    expect(r1.container.querySelector('.stat')!.textContent).toContain('2 个进行中')
    r1.unmount()

    const r2 = render(() => <TransferPage sub="copy" />)
    await vi.advanceTimersByTimeAsync(0)
    expect(r2.container.querySelector('.stat')!.textContent).toContain('0 个进行中')
  })

  it('an empty category says so', async () => {
    const { container } = render(() => <TransferPage sub="upload" />)
    await vi.advanceTimersByTimeAsync(0)
    expect(screen.getByText('没有任务')).toBeTruthy()
    expect(container.querySelector('.ft-head')).toBeTruthy()
    const master = screen.getByRole('checkbox', { name: '全选' }) as HTMLInputElement
    expect(master.disabled).toBe(true)
    expect(master.checked).toBe(false)
  })

  it('TaskTable master header checkbox tracks tri-state and toggles all/clear', async () => {
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    const master = screen.getByRole('checkbox', { name: '全选' }) as HTMLInputElement
    expect(master.disabled).toBe(false)
    expect(master.checked).toBe(false)
    expect(master.indeterminate).toBe(false)

    // Select one row -> indeterminate
    fireEvent.click(dataRows(container)[0]!)
    expect(master.indeterminate).toBe(true)
    expect(master.checked).toBe(false)

    // Click master -> selects all visible rows
    fireEvent.click(master)
    expect(container.querySelectorAll('.tt-row.sel')).toHaveLength(6)
    expect(master.checked).toBe(true)
    expect(master.indeterminate).toBe(false)
    expect(master.getAttribute('aria-label')).toBe('取消全选')

    // Click master again -> clears all
    fireEvent.click(master)
    expect(container.querySelectorAll('.tt-row.sel')).toHaveLength(0)
    expect(master.checked).toBe(false)
  })

  it('a sub it does not know shows 全部', async () => {
    const { container } = render(() => <TransferPage sub="unknown" />)
    await vi.advanceTimersByTimeAsync(0)
    expect(dataRows(container)).toHaveLength(6)
  })

  it('makes no task requests while a guest or while signing in again', async () => {
    mockState.guest = true
    mockState.admin = false
    const r1 = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(2000)
    fireEvent.click(screen.getByRole('button', { name: '刷新' }))
    fireEvent.click(screen.getByRole('button', { name: '失败0' }))
    await vi.advanceTimersByTimeAsync(0)
    expect(mockState.taskList).not.toHaveBeenCalled()
    r1.unmount()

    mockState.guest = false
    mockState.relogin = true
    const r2 = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(2000)
    fireEvent.click(screen.getByRole('button', { name: '刷新' }))
    await vi.advanceTimersByTimeAsync(0)
    expect(mockState.taskList).not.toHaveBeenCalled()
    r2.unmount()
  })
})

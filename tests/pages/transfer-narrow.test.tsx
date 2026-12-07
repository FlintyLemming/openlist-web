import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TaskInfo, TaskType } from '~/api/task'
import type { User } from '~/api/types'

const mocks = vi.hoisted(() => ({
  taskList: vi.fn(),
  settingList: vi.fn(),
  offlineTools: vi.fn(),
  me: { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false } as User | null,
  admin: true,
  account: '1\nadmin\n/',
}))

vi.mock('~/api/task', async (orig) => ({
  ...(await orig<object>()),
  taskList: (...a: unknown[]) => mocks.taskList(...a),
}))
vi.mock('~/api/admin', async (orig) => ({
  ...(await orig<object>()),
  settingList: (...a: unknown[]) => mocks.settingList(...a),
}))
vi.mock('~/api/offline', async (orig) => ({
  ...(await orig<object>()),
  offlineTools: (...a: unknown[]) => mocks.offlineTools(...a),
}))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => mocks.me,
  isAdmin: () => mocks.admin,
  account: () => mocks.account,
  isGuest: () => false,
  relogin: () => false,
  permBit: (p: number) => !!mocks.me && (((mocks.me.permission >> p) & 1) === 1),
}))

import { setLocale } from '~/i18n'
import TransferPage from '~/pages/transfer/TransferPage'
import { initRouter, loc } from '~/state/router'
import { tasks } from '~/state/tasks'
import { initViewport } from '~/state/viewport'
import { closeMenu } from '~/ui/Menu'
import { useNarrow } from '../viewport'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const mk = (id: string, state: number, name: string, x: Partial<TaskInfo> = {}): TaskInfo => ({
  id, name, creator: 'admin', creator_role: 2, state, status: '', progress: 0,
  start_time: '2026-12-01T10:00:00Z', end_time: null, total_bytes: 0, error: '', ...x,
})

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-01T10:00:00Z') })
  useNarrow()
  history.replaceState(null, '', '/@transfer')
  initRouter('/')
  mocks.me = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0x71ff, disabled: false }
  mocks.admin = true
  mocks.account = '1\nadmin\n/'
  mocks.settingList.mockReset().mockResolvedValue(ok([]))
  mocks.offlineTools.mockReset().mockResolvedValue(ok(['SimpleHttp']))
  mocks.taskList.mockReset().mockImplementation(async (type: TaskType, which: 'undone' | 'done') => {
    if (type === 'offline_download' && which === 'undone') {
      return ok([mk('d1', 1, 'download https://h/ubuntu.iso to (/本地存储/下载)', { progress: 42, total_bytes: 1024 * 1024 })])
    }
    if (type === 'offline_download' && which === 'done') {
      return ok([
        mk('d3', 7, 'download https://example.com/files/archive.zip to (/本地存储/下载)', {
          error: '404 Not Found',
          total_bytes: 2048,
          end_time: '2026-12-01T10:02:00Z',
        }),
      ])
    }
    return ok([])
  })
  tasks.reset()
})

afterEach(async () => {
  closeMenu()
  cleanup()
  tasks.reset()
  initViewport(undefined)
  vi.useRealTimers()
  await setLocale('zh-CN')
})

describe('TransferPage on a phone (< 768px)', () => {
  it('the category column becomes a select at the top', async () => {
    mocks.admin = false
    const r1 = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    expect(r1.container.querySelector('.tr-side, .tp-side')).toBeNull()
    const sel1 = screen.getByRole('combobox', { name: '分类' }) as HTMLSelectElement
    expect([...sel1.options].map((o) => o.text)).toEqual(['全部', '离线下载', '上传', '复制 / 移动', '解压'])
    r1.unmount()

    mocks.admin = true
    const r2 = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    expect(r2.container.querySelector('.tr-side, .tp-side')).toBeNull()
    const sel = screen.getByRole('combobox', { name: '分类' }) as HTMLSelectElement
    expect([...sel.options].map((o) => o.text)).toEqual(['全部', '离线下载', '上传', '复制 / 移动', '解压', '下载器设置'])

    const visited: string[] = []
    for (const opt of [...sel.options]) {
      fireEvent.change(sel, { target: { value: opt.value } })
      visited.push(loc().path)
    }
    expect(visited).toEqual(['/@transfer', '/@transfer/offline', '/@transfer/upload', '/@transfer/copy', '/@transfer/decompress', '/@transfer/downloaders'])
  })

  it('the table keeps 名称, 状态 and 进度 with 44px rows and minW <= 280px', async () => {
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    const heads = screen.getAllByRole('columnheader').map((h) => h.textContent?.trim() ?? '')
    expect(heads).toEqual(['', '名称', '状态', '进度'])
    const grid = container.querySelector<HTMLElement>('.ft.tt')!
    expect(grid.style.getPropertyValue('--ft-rh')).toBe('44px')
    expect(parseInt(grid.style.getPropertyValue('--ft-min'), 10)).toBeLessThanOrEqual(280)
  })

  it('a failed task says its error under its name, beside its state, rather than squeezed into 进度', async () => {
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    const row = [...container.querySelectorAll<HTMLElement>('.tt-row')].find((r) => r.textContent?.includes('archive.zip'))!
    const cells = [...row.querySelectorAll(':scope > [role="gridcell"]')]
    expect(cells).toHaveLength(4)
    expect(cells[2]!.querySelector('.st')!.textContent).toBe('失败')
    expect(cells[2]!.querySelector('.tt-note')!.textContent).toBe('404 Not Found')
    expect(cells[3]!.textContent).toBe('')
    // A running task keeps its bar and percentage in 进度, and no note.
    const running = [...container.querySelectorAll<HTMLElement>('.tt-row')].find((r) => r.textContent?.includes('ubuntu.iso'))!
    expect(running.querySelector('.tt-note')).toBeNull()
    expect(running.querySelector('.tt-pb')!.textContent).toBe('42%')
  })

  it('the toolbar keeps 新增下载, the filter and ⋯', async () => {
    render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    const tb = screen.getByRole('toolbar', { name: '传输工具栏' })
    expect(tb.querySelector('button.primary')?.textContent?.trim()).toBe('新增下载')
    expect(screen.getByRole('group', { name: '任务筛选' })).toBeTruthy()
    const more = screen.getByRole('button', { name: '更多' })
    fireEvent.click(more)

    const menu = screen.getByRole('menu')
    expect(menu.classList.contains('sheet')).toBe(true)
    const children = [...menu.children].map((el) =>
      el.getAttribute('role') === 'separator'
        ? '|'
        : `${el.textContent?.trim()}${el.getAttribute('aria-disabled') === 'true' ? '(off)' : ''}`,
    )
    expect(children).toEqual([
      '重试(off)',
      '取消(off)',
      '删除(off)',
      '|',
      '清除已完成',
      '重试全部失败',
      '清除全部已结束（含失败）',
      '|',
      '刷新',
    ])
  })

  it('tapping a row opens its sheet: details, then what can be done', async () => {
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    const d3 = [...container.querySelectorAll<HTMLElement>('.tt-row')].find((el) => el.textContent?.includes('archive.zip'))!
    expect(d3).toBeTruthy()

    fireEvent.pointerDown(d3, { pointerType: 'touch', pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(d3, { pointerType: 'touch', pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.click(d3)

    const menu = screen.getByRole('menu')
    expect(menu.classList.contains('sheet')).toBe(true)
    const items = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    const disabledLabels = items.filter((el) => el.getAttribute('aria-disabled') === 'true').map((el) => el.textContent?.trim())
    const enabledLabels = items.filter((el) => el.getAttribute('aria-disabled') !== 'true').map((el) => el.textContent?.trim())
    expect(disabledLabels.join('\n')).toContain('archive.zip')
    expect(disabledLabels.join('\n')).toContain('2 KB')
    expect(disabledLabels.join('\n')).toContain('本地存储/下载')
    expect(disabledLabels.join('\n')).toContain('404 Not Found')
    expect(enabledLabels.slice(0, 3)).toEqual(['重试', '复制链接', '删除'])
    expect(enabledLabels).toContain('复制错误信息')
  })

  it('uses English colon ": " instead of full-width "：" in the touch detail sheet when locale is en', async () => {
    await setLocale('en')
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    const d3 = [...container.querySelectorAll<HTMLElement>('.tt-row')].find((el) => el.textContent?.includes('archive.zip'))!

    fireEvent.pointerDown(d3, { pointerType: 'touch', pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(d3, { pointerType: 'touch', pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.click(d3)

    const menu = screen.getByRole('menu')
    const disabledLabels = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"][aria-disabled="true"]')].map((el) => el.textContent?.trim() ?? '')
    expect(disabledLabels).toContain('Size: 2 KB')
    expect(disabledLabels).toContain('Destination: 本地存储/下载')
    expect(disabledLabels.join('\n')).not.toContain('：')
  })

  it('tapping a group row offers 展开分组 / 收起分组 in its bottom sheet', async () => {
    mocks.taskList.mockImplementation(async (type: TaskType, which: 'undone' | 'done') => {
      if (type === 'offline_download_transfer' && which === 'undone') {
        return ok([
          mk('t1', 1, 'transfer [](/tmp/12345678-1234-1234-1234-1234567890ab/album/a.mp3) to [/本地存储](/音乐/album)', { progress: 50, total_bytes: 1000 }),
          mk('t2', 1, 'transfer [](/tmp/12345678-1234-1234-1234-1234567890ab/album/b.mp3) to [/本地存储](/音乐/album)', { progress: 20, total_bytes: 2000 }),
        ])
      }
      return ok([])
    })
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    const groupRow = container.querySelector<HTMLElement>('.tt-row')!
    expect(container.querySelectorAll('.tt-row')).toHaveLength(1)

    fireEvent.pointerDown(groupRow, { pointerType: 'touch', pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(groupRow, { pointerType: 'touch', pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.click(groupRow)

    fireEvent.click(screen.getByRole('menuitem', { name: '展开分组' }))
    expect(container.querySelectorAll('.tt-row')).toHaveLength(3)

    fireEvent.pointerDown(groupRow, { pointerType: 'touch', pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(groupRow, { pointerType: 'touch', pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.click(groupRow)

    fireEvent.click(screen.getByRole('menuitem', { name: '收起分组' }))
    expect(container.querySelectorAll('.tt-row')).toHaveLength(1)
  })

  it('long-pressing a row enters touch multi-select with SelectBar and × exits it', async () => {
    const { container } = render(() => <TransferPage sub="" />)
    await vi.advanceTimersByTimeAsync(0)
    const rows = [...container.querySelectorAll<HTMLElement>('.tt-row')]
    const grid = container.querySelector<HTMLElement>('.ft.tt')!

    fireEvent.pointerDown(rows[0]!, { pointerType: 'touch', pointerId: 1, clientX: 10, clientY: 10 })
    vi.advanceTimersByTime(500)
    fireEvent.pointerUp(rows[0]!, { pointerType: 'touch', pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.click(rows[0]!)
    expect(grid.classList.contains('selecting')).toBe(true)
    expect(rows[0]!.getAttribute('aria-selected')).toBe('true')
    expect(screen.queryByRole('menu')).toBeNull()
    const bar = container.querySelector<HTMLElement>('.selbar')!
    expect(bar).toBeTruthy()
    expect(bar.textContent).toContain('已选择 1 个任务')
    expect(container.querySelector('.stat')).toBeNull()

    fireEvent.pointerDown(rows[1]!, { pointerType: 'touch', pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(rows[1]!, { pointerType: 'touch', pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.click(rows[1]!)
    expect(rows[1]!.getAttribute('aria-selected')).toBe('true')
    expect(bar.textContent).toContain('已选择 2 个任务')
    // All 2 tasks are selected, so SelectBar button flips to 取消全选
    expect(screen.getByRole('button', { name: '取消全选' })).toBeTruthy()

    // × exits multi-select and restores status bar
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(grid.classList.contains('selecting')).toBe(false)
    expect(container.querySelector('.selbar')).toBeNull()
    expect(container.querySelector('.stat')).toBeTruthy()

    // Tapping header master checkbox selects all and enters multi-select
    const master = screen.getByRole('checkbox', { name: '全选' }) as HTMLInputElement
    fireEvent.pointerDown(master, { pointerType: 'touch', pointerId: 2, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(master, { pointerType: 'touch', pointerId: 2, clientX: 10, clientY: 10 })
    fireEvent.click(master)
    expect(grid.classList.contains('selecting')).toBe(true)
    expect(container.querySelector('.selbar')?.textContent).toContain('已选择 2 个任务')
    fireEvent.click(screen.getByRole('button', { name: '取消全选' }))
    expect(container.querySelector('.selbar')).toBeNull()
  })
})

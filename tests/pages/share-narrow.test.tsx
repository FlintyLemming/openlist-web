import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData, FsListData, Obj } from '~/api/types'

const mocks = vi.hoisted(() => ({
  fsGet: vi.fn(),
  fsList: vi.fn(),
}))

vi.mock('~/api/fs', async (orig) => ({
  ...(await orig<object>()),
  fsGet: (...a: unknown[]) => mocks.fsGet(...a),
  fsList: (...a: unknown[]) => mocks.fsList(...a),
}))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => null,
  token: () => '',
  isGuest: () => false,
  setting: () => 'MyNAS',
  settingBool: (k: string) => k === 'package_download',
}))

import SharePage from '~/pages/share/SharePage'
import { setTouchSelecting } from '~/pages/files/touch'
import { initRouter, route } from '~/state/router'
import { initViewport } from '~/state/viewport'
import { closeMenu } from '~/ui/Menu'
import { useNarrow } from '../viewport'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const F = (name: string, is_dir = false): Obj => ({
  name, size: 1024, is_dir, modified: '2026-12-01T00:00:00Z', created: '2026-12-01T00:00:00Z',
  sign: '', thumb: '', type: is_dir ? 1 : 4,
})
const G = (o: Obj): FsGetData => ({ ...o, raw_url: '', readme: '', header: '', provider: 'unknown', related: null })

beforeEach(() => {
  useNarrow()
  sessionStorage.clear()
  mocks.fsGet.mockReset().mockResolvedValue(ok(G(F('共享', true))))
  mocks.fsList.mockReset().mockResolvedValue(
    ok<FsListData>({ content: [F('x.txt')], total: 1, readme: '', header: '', write: false, provider: 'unknown' }),
  )
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
})

afterEach(() => {
  closeMenu()
  setTouchSelecting(false)
  cleanup()
  sessionStorage.clear()
  initViewport(undefined)
  vi.restoreAllMocks()
})

describe('SharePage on a phone (< 768px)', () => {
  it('shows only ⋯ in toolbar (including 刷新), last two path segments, and 名称 + 大小 columns', async () => {
    history.replaceState(null, '', '/@s/VBmIstNM/a/b/c')
    initRouter('/')
    const { container } = render(() => <SharePage sid={route().params.sid ?? ''} path={route().params.path ?? '/'} />)

    await screen.findByText('x.txt')

    // Toolbar: only ⋯ button, opening bottom sheet with download/package/copy + views + refresh
    const tb = screen.getByRole('toolbar', { name: '工具栏' })
    const buttons = [...tb.querySelectorAll('button')]
    expect(buttons).toHaveLength(1)
    expect(buttons[0]!.getAttribute('aria-label')).toBe('更多')
    fireEvent.click(buttons[0]!)
    const menu = screen.getByRole('menu')
    expect(menu.classList.contains('sheet')).toBe(true)
    const labels = [...menu.querySelectorAll('[role^="menuitem"]')].map((el) => el.textContent?.trim())
    expect(labels).toEqual(['下载', '打包下载', '复制直链', '列表', '网格', '全选', '刷新'])

    const callsBefore = mocks.fsList.mock.calls.length
    fireEvent.click(screen.getByRole('menuitem', { name: '刷新' }))
    expect(mocks.fsList.mock.calls.length).toBeGreaterThan(callsBefore)
    await screen.findByText('x.txt')

    // Address bar: only last two segments (… › b › c)
    const tap = container.querySelector('.path-tap')!
    expect(tap).toBeTruthy()
    expect([...tap.querySelectorAll('.pt')].map((el) => el.textContent?.trim())).toEqual(['b', 'c'])
    expect(tap.textContent).toContain('…')

    // Table: only checkbox + 名称 + 大小
    const heads = screen.getAllByRole('columnheader').map((h) => h.textContent?.replace(/[▲▼]/g, '').trim() ?? '')
    expect(heads).toEqual(['', '名称', '大小'])
  })

  it('shows SelectBar in touch multi-select mode and exits cleanly via ×', async () => {
    mocks.fsList.mockResolvedValue(
      ok<FsListData>({ content: [F('x.txt'), F('y.txt')], total: 2, readme: '', header: '', write: false, provider: 'unknown' }),
    )
    history.replaceState(null, '', '/@s/VBmIstNM')
    initRouter('/')
    const { container } = render(() => <SharePage sid={route().params.sid ?? ''} path={route().params.path ?? '/'} />)
    await screen.findByText('x.txt')

    const rows = [...container.querySelectorAll<HTMLElement>('.ft-row')]
    const ck = rows[0]!.querySelector<HTMLInputElement>('.ck')!
    fireEvent.pointerDown(rows[0]!, { pointerType: 'touch', pointerId: 1, clientX: 5, clientY: 5 })
    fireEvent.pointerUp(rows[0]!, { pointerType: 'touch', pointerId: 1, clientX: 5, clientY: 5 })
    fireEvent.click(ck)

    const bar = container.querySelector<HTMLElement>('.selbar')!
    expect(bar).toBeTruthy()
    expect(bar.textContent).toContain('1')

    // 全选 selects both items and flips the button to 取消全选
    fireEvent.click(screen.getByRole('button', { name: '全选' }))
    expect(bar.textContent).toContain('2')
    expect(screen.getByRole('button', { name: '取消全选' })).toBeTruthy()

    // 更多 opens bottom sheet with share actions
    const moreBtn = [...bar.querySelectorAll('button')].find((b) => b.textContent?.includes('更多'))!
    fireEvent.click(moreBtn)
    const menu = screen.getByRole('menu')
    expect(menu.classList.contains('sheet')).toBe(true)
    expect(menu.textContent).toContain('下载')
    closeMenu()

    // 取消全选 clears selection and restores status bar
    fireEvent.click(screen.getByRole('button', { name: '取消全选' }))
    expect(container.querySelector('.selbar')).toBeNull()
    expect(container.querySelector('.stat')).toBeTruthy()
  })

  it('toolbar ⋯ sheet 全选 selects all and enters multi-select, then offers 取消全选', async () => {
    mocks.fsList.mockResolvedValue(
      ok<FsListData>({ content: [F('x.txt'), F('y.txt')], total: 2, readme: '', header: '', write: false, provider: 'unknown' }),
    )
    history.replaceState(null, '', '/@s/VBmIstNM')
    initRouter('/')
    const { container } = render(() => <SharePage sid={route().params.sid ?? ''} path={route().params.path ?? '/'} />)
    await screen.findByText('x.txt')

    const more = screen.getByRole('button', { name: '更多' })
    fireEvent.click(more)
    fireEvent.click(screen.getByRole('menuitem', { name: '全选' }))
    expect(container.querySelector('.selbar')?.textContent).toContain('2')
    expect(container.querySelector('.ft')?.classList.contains('selecting')).toBe(true)

    fireEvent.click(more)
    fireEvent.click(screen.getByRole('menuitem', { name: '取消全选' }))
    expect(container.querySelector('.selbar')).toBeNull()
    expect(container.querySelector('.ft')?.classList.contains('selecting')).toBe(false)
  })

  it('opens bottom sheet on contextmenu even when pointerType is absent (iOS/Firefox)', async () => {
    history.replaceState(null, '', '/@s/VBmIstNM')
    initRouter('/')
    const { container } = render(() => <SharePage sid={route().params.sid ?? ''} path={route().params.path ?? '/'} />)
    await screen.findByText('x.txt')

    const row = container.querySelector<HTMLElement>('.ft-row')!
    fireEvent.contextMenu(row)
    const menu = screen.getByRole('menu')
    expect(menu.classList.contains('sheet')).toBe(true)
  })
})

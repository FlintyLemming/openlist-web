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
  cleanup()
  sessionStorage.clear()
  initViewport(undefined)
  vi.restoreAllMocks()
})

describe('SharePage on a phone (< 768px)', () => {
  it('shows only ⋯ in toolbar, last two path segments, and 名称 + 大小 columns', async () => {
    history.replaceState(null, '', '/@s/VBmIstNM/a/b/c')
    initRouter('/')
    const { container } = render(() => <SharePage sid={route().params.sid ?? ''} path={route().params.path ?? '/'} />)

    await screen.findByText('x.txt')

    // Toolbar: only ⋯ button, opening bottom sheet with download/package/copy + views
    const tb = screen.getByRole('toolbar', { name: '工具栏' })
    const buttons = [...tb.querySelectorAll('button')]
    expect(buttons).toHaveLength(1)
    expect(buttons[0]!.getAttribute('aria-label')).toBe('更多')
    fireEvent.click(buttons[0]!)
    const menu = screen.getByRole('menu')
    expect(menu.classList.contains('sheet')).toBe(true)
    const labels = [...menu.querySelectorAll('[role^="menuitem"]')].map((el) => el.textContent?.trim())
    expect(labels).toEqual(['下载', '打包下载', '复制直链', '列表', '网格'])
    closeMenu()

    // Address bar: only last two segments (… › b › c)
    const tap = container.querySelector('.path-tap')!
    expect(tap).toBeTruthy()
    expect([...tap.querySelectorAll('.pt')].map((el) => el.textContent?.trim())).toEqual(['b', 'c'])
    expect(tap.textContent).toContain('…')

    // Table: only checkbox + 名称 + 大小
    const heads = screen.getAllByRole('columnheader').map((h) => h.textContent?.replace(/[▲▼]/g, '').trim() ?? '')
    expect(heads).toEqual(['', '名称', '大小'])
  })
})

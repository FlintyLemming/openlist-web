import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const api = vi.hoisted(() => ({ fsList: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('~/state/session', async (orig) => ({ ...(await orig<object>()), can: () => true, permBit: () => true }))

import { Toolbar } from '~/pages/files/Toolbar'
import { clearClip, setClip } from '~/state/clipboard'
import { dir } from '~/state/files'
import { initRouter } from '~/state/router'
import { dispatchSel } from '~/state/selection'
import { initViewport } from '~/state/viewport'
import { closeMenu } from '~/ui/Menu'
import { useNarrow } from '../viewport'

const obj = (name: string, is_dir = false): Obj => ({ name, size: 5, is_dir, modified: '', created: '', sign: '', thumb: '', type: 0 })

beforeEach(async () => {
  history.replaceState(null, '', '/a')
  initRouter('/')
  api.fsList.mockResolvedValue({
    code: 200, message: '', data: { content: [obj('f.txt'), obj('d', true)], total: 2, readme: '', header: '', write: true, provider: 'Local' },
  })
  await dir.open('/a', { refresh: true })
})
afterEach(() => {
  cleanup()
  closeMenu()
  clearClip()
  dispatchSel({ t: 'clear' })
  initViewport(undefined)
})

const buttons = () => screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim())
const sheet = () => {
  fireEvent.click(screen.getByRole('button', { name: '更多' }))
  const menu = screen.getByRole('menu')
  expect(menu.classList.contains('sheet')).toBe(true)
  return [...menu.children].map((el) => (el.getAttribute('role') === 'separator' ? '|' : `${el.textContent}${el.getAttribute('aria-disabled') ? '(off)' : ''}`))
}

describe('Toolbar on a phone (spec §15)', () => {
  it('desktop keeps every button, the view switch and the view options', () => {
    render(() => <Toolbar open={vi.fn()} />)
    expect(buttons()).toEqual(['上传', '新增', '下载', '重命名', '复制到', '移动到', '删除', '分享', '更多', '列表', '网格', '视图选项'])
    expect(screen.getByRole('button', { name: '更多' }).classList.contains('icon-btn')).toBe(false)
    expect(screen.getByRole('group', { name: '视图' })).toBeTruthy()
  })

  it('keeps only 上传, 新增 and an icon-only ⋯', () => {
    useNarrow()
    render(() => <Toolbar open={vi.fn()} />)
    expect(buttons()).toEqual(['上传', '新增', '更多'])
    const more = screen.getByRole('button', { name: '更多' })
    expect(more.classList.contains('icon-btn')).toBe(true)
    expect(more.getAttribute('aria-haspopup')).toBe('menu')
    expect(document.querySelector('.bar2 .vsep')).toBeNull()
  })

  it('⋯ with nothing selected hides disabled selection actions and puts view, sort, refresh and selectAll first', () => {
    useNarrow()
    render(() => <Toolbar open={vi.fn()} />)
    expect(sheet()).toEqual([
      '列表', '网格', '|',
      '按名称排序 ↑', '按大小排序', '按修改日期排序', '文件夹和文件混合排序', '|',
      '刷新', '全选', '删除空文件夹',
    ])
    expect(screen.getByRole('menu').getAttribute('aria-label')).toBe('更多')
  })

  it('上传 and 新增 open bottom sheets on narrow screens', () => {
    useNarrow()
    render(() => <Toolbar open={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '上传' }))
    expect(screen.getByRole('menu').classList.contains('sheet')).toBe(true)
    closeMenu()
    fireEvent.click(screen.getByRole('button', { name: '新增' }))
    expect(screen.getByRole('menu').classList.contains('sheet')).toBe(true)
  })

  it('a selected file makes its actions live; 粘贴 appears once something was copied', () => {
    useNarrow()
    render(() => <Toolbar open={vi.fn()} />)
    dispatchSel({ t: 'click', name: 'f.txt' })
    setClip({ mode: 'copy', dir: '/b', names: ['x'] })
    const items = sheet()
    expect(items.slice(0, 6)).toEqual(['下载', '重命名', '复制到', '移动到', '删除', '分享'])
    expect(items).toContain('详细信息')
    expect(items).toContain('粘贴')
  })

  it('widening the window brings the desktop toolbar back', () => {
    const mm = useNarrow()
    render(() => <Toolbar open={vi.fn()} />)
    mm.set(false)
    expect(buttons()).toContain('下载')
    expect(buttons()).toContain('视图选项')
  })
})

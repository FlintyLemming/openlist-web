import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'
import { emptySel, reduceSel, type Sel, type SelAction } from '~/lib/selection'
import { FileTable } from '~/pages/files/FileTable'
import { defaultPrefs, prefs, setPref } from '~/state/prefs'
import { closeMenu } from '~/ui/Menu'

const mk = (name: string, is_dir = false): Obj =>
  ({ name, size: 2048, is_dir, modified: '2024-11-02T20:55:00Z', created: '2024-11-01T09:30:00Z', sign: '', thumb: '', type: 0 })

function mount(objs: Obj[], init: Sel = emptySel) {
  const [sel, setSel] = createSignal(init)
  const order = objs.map((o) => o.name)
  const dispatch = vi.fn((a: SelAction) => setSel((s) => reduceSel(s, a, order)))
  const onOpen = vi.fn()
  const r = render(() => (
    <FileTable objs={objs} sel={sel()} dispatch={dispatch} onOpen={onOpen} hrefOf={(o) => `/x/${encodeURIComponent(o.name)}`} />
  ))
  const row = (name: string) => screen.getByText(name).closest('[role="row"]') as HTMLElement
  return { ...r, sel, dispatch, onOpen, row }
}

beforeEach(() => {
  const d = defaultPrefs()
  setPref('sort', d.sort)
  setPref('showCreated', false)
  setPref('colWidths', d.colWidths)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
})
afterEach(() => {
  cleanup()
  closeMenu()
  vi.restoreAllMocks()
})

describe('FileTable', () => {
  it('renders the Synology columns and only a window of a large folder', () => {
    const objs = Array.from({ length: 3000 }, (_, i) => mk(`file-${String(i + 1).padStart(4, '0')}.txt`))
    const { container } = mount(objs)
    const heads = screen.getAllByRole('columnheader').map((h) => h.textContent?.replace(/[▲▼]/g, '').trim())
    expect(heads).toEqual(['', '名称', '大小', '文件类型', '修改日期'])
    const rows = container.querySelectorAll('.ft-row')
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.length).toBeLessThan(60)
    expect(screen.getByRole('grid').getAttribute('aria-rowcount')).toBe('3001')
  })

  it('shows size, type and date; folders have no size', () => {
    const { row } = mount([mk('Extras', true), mk('poster.jpg')])
    const cells = (n: string) => [...row(n).querySelectorAll('[role="gridcell"]')].map((c) => c.textContent)
    expect(cells('Extras').slice(2)).toEqual(['', '文件夹', '2024-11-02 20:55'])
    expect(cells('poster.jpg').slice(2)).toEqual(['2 KB', 'JPG 文件', '2024-11-02 20:55'])
    const link = screen.getByText('poster.jpg').closest('a')!
    expect(link.getAttribute('href')).toBe('/x/poster.jpg')
  })

  it('maps clicks to Explorer selection and marks rows aria-selected', () => {
    const { row, dispatch, sel } = mount(['a', 'b', 'c', 'd'].map((n) => mk(n)))
    fireEvent.click(row('b'))
    fireEvent.click(row('d'), { shiftKey: true })
    expect([...sel().selected].sort()).toEqual(['b', 'c', 'd'])
    fireEvent.click(row('c'), { ctrlKey: true })
    expect([...sel().selected].sort()).toEqual(['b', 'd'])
    expect(row('d').getAttribute('aria-selected')).toBe('true')
    expect(row('c').getAttribute('aria-selected')).toBe('false')
    fireEvent.click(row('a').querySelector('input[type="checkbox"]')!)
    expect([...sel().selected].sort()).toEqual(['a', 'b', 'd'])
    expect(dispatch.mock.calls.map(([a]) => a.t)).toEqual(['click', 'range', 'toggle', 'toggle'])
  })

  it('a left click on the name link selects instead of navigating', () => {
    const { row, sel } = mount([mk('a'), mk('b')])
    const link = screen.getByText('b').closest('a')!
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true })
    link.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    expect([...sel().selected]).toEqual(['b'])
    expect(row('b').classList.contains('sel')).toBe(true)
  })

  it('double-click opens, clicking blank space clears', () => {
    const { row, onOpen, dispatch } = mount([mk('dir', true), mk('a')])
    fireEvent.dblClick(row('dir'))
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ name: 'dir' }))
    fireEvent.click(document.querySelector('.ft-body')!)
    expect(dispatch.mock.calls.at(-1)![0]).toEqual({ t: 'clear' })
  })

  it('header clicks cycle the sort; the header menu toggles 创建日期', () => {
    mount([mk('a')])
    const size = screen.getByRole('button', { name: /大小/ })
    fireEvent.click(size)
    expect(prefs.sort).toEqual({ key: 'size', dir: 'asc' })
    expect(size.closest('[role="columnheader"]')!.getAttribute('aria-sort')).toBe('ascending')
    fireEvent.click(size)
    expect(prefs.sort).toEqual({ key: 'size', dir: 'desc' })
    fireEvent.click(size)
    expect(prefs.sort.key).toBeNull()
    fireEvent.contextMenu(screen.getAllByRole('columnheader')[1]!)
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '创建日期' }))
    expect(prefs.showCreated).toBe(true)
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent?.trim()).at(-1)).toBe('创建日期')
  })

  it('header master checkbox tracks tri-state, toggles all/clear, guards empty list, and keeps grid focus on mouse click', () => {
    const { row, sel, unmount } = mount(['a', 'b', 'c'].map((n) => mk(n)))
    const grid = screen.getByRole('grid')
    const master = screen.getByRole('checkbox', { name: '全选' }) as HTMLInputElement
    expect(master.checked).toBe(false)
    expect(master.indeterminate).toBe(false)
    expect(master.disabled).toBe(false)

    // Partial selection sets indeterminate
    fireEvent.click(row('a'))
    expect(master.checked).toBe(false)
    expect(master.indeterminate).toBe(true)
    expect(master.getAttribute('aria-label')).toBe('全选')

    // Clicking from indeterminate selects all and keeps grid focused
    const md = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    master.dispatchEvent(md)
    expect(md.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(grid)
    fireEvent.click(master)
    expect([...sel().selected].sort()).toEqual(['a', 'b', 'c'])
    expect(master.checked).toBe(true)
    expect(master.indeterminate).toBe(false)
    expect(master.getAttribute('aria-label')).toBe('取消全选')

    // Clicking when all selected clears selection
    fireEvent.click(master)
    expect([...sel().selected]).toEqual([])
    expect(master.checked).toBe(false)
    expect(master.indeterminate).toBe(false)
    expect(master.getAttribute('aria-label')).toBe('全选')

    // Clicking the header checkbox cell padding also toggles
    fireEvent.click(master.closest('.ft-ck')!)
    expect([...sel().selected].sort()).toEqual(['a', 'b', 'c'])
    unmount()

    // Empty list disables master checkbox and never shows vacuous checked state
    mount([])
    const emptyMaster = screen.getByRole('checkbox', { name: '全选' }) as HTMLInputElement
    expect(emptyMaster.disabled).toBe(true)
    expect(emptyMaster.checked).toBe(false)
    expect(emptyMaster.indeterminate).toBe(false)
  })
})

describe('FileTable showing search hits (T11 backlog)', () => {
  it('hits stay in the order the server gave: the headers are plain labels with no arrow, and a click keeps the sort', () => {
    setPref('sort', { key: 'size', dir: 'desc' })
    const objs = [mk('b.txt'), mk('a.txt')]
    render(() => (
      <FileTable objs={objs} sel={emptySel} dispatch={vi.fn()} onOpen={vi.fn()} hrefOf={() => '#'} where={{ of: () => '/x', go: vi.fn() }} />
    ))
    const heads = screen.getAllByRole('columnheader')
    expect(heads.map((h) => h.textContent?.trim())).toEqual(['', '名称', '位置', '大小', '文件类型'])
    expect(heads.some((h) => h.hasAttribute('aria-sort'))).toBe(false)
    expect(document.querySelector('.ft-head .so')).toBeNull()
    expect(document.querySelectorAll('.ft-head button')).toHaveLength(0)
    fireEvent.click(screen.getByText('大小'))
    fireEvent.click(screen.getByText('名称'))
    expect({ ...prefs.sort }).toEqual({ key: 'size', dir: 'desc' })
    expect([...document.querySelectorAll('.ft-row a')].map((a) => a.textContent)).toEqual(['b.txt', 'a.txt'])
  })

  it('the folder listing keeps its sortable headers', () => {
    setPref('sort', { key: 'size', dir: 'desc' })
    mount([mk('a.txt')])
    expect(screen.getByRole('columnheader', { name: /大小/ }).getAttribute('aria-sort')).toBe('descending')
    fireEvent.click(screen.getByRole('button', { name: /名称/ }))
    expect(prefs.sort.key).toBe('name')
  })

  it('a page-local sort is used and set instead of the global one', () => {
    setPref('sort', { key: 'name', dir: 'desc' })
    const set = vi.fn()
    render(() => (
      <FileTable
        objs={[mk('a.txt')]}
        sel={emptySel}
        dispatch={vi.fn()}
        onOpen={vi.fn()}
        hrefOf={() => '#'}
        sort={{ state: { key: null, dir: 'asc' }, set }}
      />
    ))
    expect(screen.getByRole('columnheader', { name: /名称/ }).getAttribute('aria-sort')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /大小/ }))
    expect(set).toHaveBeenCalledWith({ key: 'size', dir: 'asc' })
    expect({ ...prefs.sort }).toEqual({ key: 'name', dir: 'desc' })
  })
})

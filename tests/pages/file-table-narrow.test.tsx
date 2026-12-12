import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'
import { emptySel, reduceSel, type SelAction } from '~/lib/selection'
import { FileTable } from '~/pages/files/FileTable'
import { defaultPrefs, setPref } from '~/state/prefs'
import { initViewport } from '~/state/viewport'
import { closeMenu } from '~/ui/Menu'
import { useNarrow } from '../viewport'

const mk = (name: string, is_dir = false): Obj =>
  ({ name, size: 2048, is_dir, modified: '2024-11-02T20:55:00Z', created: '2024-11-01T09:30:00Z', sign: '', thumb: '', type: 0 })

function mount(objs: Obj[], where?: { of: (o: Obj) => string; go: (f: string) => void }) {
  const [sel, setSel] = createSignal(emptySel)
  const order = objs.map((o) => o.name)
  const dispatch = vi.fn((a: SelAction) => setSel((s) => reduceSel(s, a, order)))
  render(() => <FileTable objs={objs} sel={sel()} dispatch={dispatch} onOpen={vi.fn()} hrefOf={() => '#'} where={where} />)
}
const heads = () => screen.getAllByRole('columnheader').map((h) => h.textContent?.replace(/[▲▼]/g, '').trim())
const cells = (name: string) => [...(screen.getByText(name).closest('[role="row"]') as HTMLElement).querySelectorAll('[role="gridcell"]')].map((c) => c.textContent)
const grid = () => screen.getByRole('grid') as HTMLElement

beforeEach(() => {
  const d = defaultPrefs()
  setPref('showCreated', true)
  setPref('colWidths', { ...d.colWidths, size: 300 }) // widened on a desktop: must not squeeze a phone
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
})
afterEach(() => {
  cleanup()
  closeMenu()
  initViewport(undefined)
  setPref('showCreated', false)
  setPref('colWidths', defaultPrefs().colWidths)
  setPref('sort', defaultPrefs().sort)
  vi.restoreAllMocks()
})

describe('FileTable on a phone (spec §15: check box, name, size)', () => {
  it('keeps the check box (40px), the name and a fixed-width size column, and floors row height to 36px', () => {
    useNarrow()
    mount([mk('Extras', true), mk('poster.jpg')])
    expect(heads()).toEqual(['', '名称', '大小'])
    expect(grid().style.getPropertyValue('--ft-cols')).toBe('40px minmax(120px, 1fr) 84px')
    expect(grid().style.getPropertyValue('--ft-min')).toBe('244px')
    expect(grid().style.getPropertyValue('--ft-rh')).toBe('36px')
    expect(cells('poster.jpg')).toEqual(['', 'poster.jpg', '2 KB'])
    expect(cells('Extras')).toEqual(['', 'Extras', ''])
    expect(document.querySelector('.ft-rs')).toBeNull() // no column resizing
  })

  it('search hits lose the 位置 column and show their path below the searched folder instead', () => {
    useNarrow()
    mount([mk('sub/deep/a.txt')], { of: () => '/x/sub/deep', go: vi.fn() })
    expect(heads()).toEqual(['', '名称', '大小'])
    expect(cells('sub/deep/a.txt')).toEqual(['', 'sub/deep/a.txt', '2 KB'])
  })

  it('the header has no column menu (no date columns to show)', () => {
    useNarrow()
    mount([mk('a')])
    fireEvent.contextMenu(screen.getAllByRole('columnheader')[1]!)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('the desktop table is unchanged, and comes back when the window widens', () => {
    const mm = useNarrow(false)
    mount([mk('a')], undefined)
    expect(heads()).toEqual(['', '名称', '大小', '文件类型', '修改日期', '创建日期'])
    expect(grid().style.getPropertyValue('--ft-cols')).toBe('32px minmax(120px, 1fr) 300px 124px 148px 148px')
    expect(grid().style.getPropertyValue('--ft-rh')).toBe('28px')
    mm.set(true)
    expect(heads()).toEqual(['', '名称', '大小'])
    expect(grid().style.getPropertyValue('--ft-rh')).toBe('36px')
    mm.set(false)
    expect(heads()).toHaveLength(6)
    expect(grid().style.getPropertyValue('--ft-rh')).toBe('28px')
  })
})

describe('FileTable on a phone: the column after the name follows the sort', () => {
  const year = new Date().getFullYear()
  const dated = (name: string, is_dir = false): Obj => ({
    ...mk(name, is_dir),
    modified: `${year}-03-04T05:06:00Z`,
    created: '2023-01-02T03:04:00Z',
  })
  const cell = (name: string) => (screen.getByText(name).closest('[role="row"]') as HTMLElement).querySelectorAll('[role="gridcell"]')[2] as HTMLElement

  it('sorted by modified date: the column is 修改日期 and shows a short date, the full one on hover', () => {
    useNarrow()
    setPref('sort', { key: 'modified', dir: 'desc' })
    mount([dated('Extras', true), dated('poster.jpg')])
    expect(heads()).toEqual(['', '名称', '修改日期'])
    expect(grid().style.getPropertyValue('--ft-cols')).toBe('40px minmax(120px, 1fr) 96px')
    expect(cells('poster.jpg')).toEqual(['', 'poster.jpg', '03-04 05:06'])
    expect(cells('Extras')).toEqual(['', 'Extras', '03-04 05:06']) // folders have a date, unlike a size
    expect(cell('poster.jpg').title).toBe(`${year}-03-04 05:06`)
    expect(screen.getAllByRole('columnheader')[2]!.getAttribute('aria-sort')).toBe('descending')
  })

  it('sorted by created date, an earlier year shows the whole date', () => {
    useNarrow()
    setPref('sort', { key: 'created', dir: 'asc' })
    mount([dated('poster.jpg')])
    expect(heads()).toEqual(['', '名称', '创建日期'])
    expect(cells('poster.jpg')).toEqual(['', 'poster.jpg', '2023-01-02'])
  })

  it('sorted by type, the column shows the type', () => {
    useNarrow()
    setPref('sort', { key: 'type', dir: 'asc' })
    mount([dated('poster.jpg')])
    expect(heads()).toEqual(['', '名称', '文件类型'])
    expect(cell('poster.jpg').textContent).not.toBe('')
    expect(cell('poster.jpg').title).toBe('')
  })

  it('tapping the header turns the direction of that same key, and sorting by size brings the size back', () => {
    useNarrow()
    setPref('sort', { key: 'modified', dir: 'asc' })
    mount([dated('poster.jpg')])
    fireEvent.click(screen.getByRole('button', { name: /修改日期/ }))
    expect(heads()).toEqual(['', '名称', '修改日期'])
    expect(screen.getAllByRole('columnheader')[2]!.getAttribute('aria-sort')).toBe('descending')
    setPref('sort', { key: 'size', dir: 'asc' })
    expect(heads()).toEqual(['', '名称', '大小'])
    expect(cells('poster.jpg')).toEqual(['', 'poster.jpg', '2 KB'])
  })

  it('search hits keep the size whatever the sort, as they have no dates', () => {
    useNarrow()
    setPref('sort', { key: 'modified', dir: 'asc' })
    mount([mk('sub/a.txt')], { of: () => '/x/sub', go: vi.fn() })
    expect(heads()).toEqual(['', '名称', '大小'])
  })

  it('the desktop table keeps all its columns whatever the sort', () => {
    useNarrow(false)
    setPref('sort', { key: 'modified', dir: 'asc' })
    mount([dated('poster.jpg')])
    expect(heads()).toEqual(['', '名称', '大小', '文件类型', '修改日期', '创建日期'])
  })
})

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
  vi.restoreAllMocks()
})

describe('FileTable on a phone (spec §15: check box, name, size)', () => {
  it('keeps the check box (40px), the name and a fixed-width size column, and floors row height to 44px', () => {
    useNarrow()
    mount([mk('Extras', true), mk('poster.jpg')])
    expect(heads()).toEqual(['', '名称', '大小'])
    expect(grid().style.getPropertyValue('--ft-cols')).toBe('40px minmax(120px, 1fr) 84px')
    expect(grid().style.getPropertyValue('--ft-min')).toBe('244px')
    expect(grid().style.getPropertyValue('--ft-rh')).toBe('44px')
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
    expect(grid().style.getPropertyValue('--ft-rh')).toBe('44px')
    mm.set(false)
    expect(heads()).toHaveLength(6)
    expect(grid().style.getPropertyValue('--ft-rh')).toBe('28px')
  })
})

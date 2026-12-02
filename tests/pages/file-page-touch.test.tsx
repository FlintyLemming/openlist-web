import { cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const api = vi.hoisted(() => ({ fsList: vi.fn(), fsGet: vi.fn(), fsDirs: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => ({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }),
  can: () => true,
  token: () => 'tok',
}))

import { FilePage } from '~/pages/files/FilePage'
import { forgetTaps, setTouchSelecting, touchSelecting } from '~/pages/files/touch'
import { initRouter } from '~/state/router'
import { setFilterText } from '~/state/search'
import { dispatchSel } from '~/state/selection'
import { initViewport } from '~/state/viewport'
import { closeMenu } from '~/ui/Menu'
import { useNarrow } from '../viewport'

const file = (name: string): Obj => ({ name, size: 5, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: 4 })

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  // '/' holds the folder a and 1.txt; /a holds x.txt and y.txt.
  api.fsList.mockImplementation(async ({ path: p }: { path: string }) => {
    const content = p === '/' ? [{ ...file('a'), is_dir: true }, file('1.txt')] : [file('x.txt'), file('y.txt')]
    return { code: 200, message: '', data: { content, total: content.length, readme: '', header: '', write: true, provider: 'Local' } }
  })
  api.fsDirs.mockResolvedValue({ code: 200, message: '', data: [{ name: 'a' }] })
  api.fsGet.mockResolvedValue({ code: 200, message: '', data: { ...file('a'), is_dir: true, raw_url: '', readme: '', header: '', provider: 'Local', related: null } })
  history.replaceState(null, '', '/')
  history.pushState(null, '', '/a') // so Back has somewhere to go
  initRouter('/')
})
afterEach(() => {
  cleanup()
  closeMenu()
  setTouchSelecting(false)
  forgetTaps()
  initViewport(undefined)
  vi.restoreAllMocks()
})

const row = (name: string) => screen.getByText(name).closest('.ft-row') as HTMLElement
const selected = () => [...document.querySelectorAll('.ft [role="row"][aria-selected="true"]')].map((r) => r.querySelector('a')?.textContent)
// Every entry: actions are menuitems, the view switches menuitemradio / menuitemcheckbox (F42).
const labels = () => [...screen.getByRole('menu').querySelectorAll('.menu-item')].map((m) => m.querySelector('.menu-label')!.textContent)
const touch = { pointerType: 'touch', pointerId: 1, clientX: 5, clientY: 5 }
const tap = (el: Element) => {
  fireEvent.pointerDown(el, touch)
  fireEvent.pointerUp(el, touch)
  fireEvent.click(el)
}
async function page(narrow = true) {
  if (narrow) useNarrow()
  render(() => <FilePage />)
  await screen.findByText('x.txt')
}
const toolbarMore = () => within(document.querySelector<HTMLElement>('.bar2')!).getByRole('button', { name: '更多' })

describe('the phone ⋯ sheet does what its items say (spec §15)', () => {
  it('全选 selects every item and enters multi-select: the selection bar shows, and the next tap toggles instead of opening', async () => {
    await page()
    fireEvent.click(toolbarMore())
    fireEvent.click(within(screen.getByRole('menu')).getByText('全选'))
    expect(selected()).toEqual(['x.txt', 'y.txt'])
    expect(touchSelecting()).toBe(true)
    expect(document.querySelector('.selbar')).not.toBeNull()
    tap(row('x.txt'))
    expect(selected()).toEqual(['y.txt'])
    expect(location.pathname).toBe('/a')
  })

  it('刷新 lists the folder again from the server', async () => {
    await page()
    api.fsList.mockClear()
    fireEvent.click(toolbarMore())
    fireEvent.click(within(screen.getByRole('menu')).getByText('刷新'))
    await waitFor(() => expect(api.fsList).toHaveBeenCalledWith(expect.objectContaining({ path: '/a', refresh: true }), expect.anything()))
  })

  it('the desktop 更多 menu runs its items too', async () => {
    await page(false)
    dispatchSel({ t: 'click', name: 'x.txt' })
    fireEvent.click(toolbarMore())
    fireEvent.click(within(screen.getByRole('menu')).getByText('详细信息'))
    expect(await screen.findByRole('dialog', { name: '详细信息' })).toBeTruthy()
  })
})

describe('the selection bar and the blank-area sheet (spec §8.4)', () => {
  it('全选 in the selection bar selects every item', async () => {
    await page()
    dispatchSel({ t: 'click', name: 'x.txt' })
    setTouchSelecting(true)
    fireEvent.click(within(document.querySelector<HTMLElement>('.selbar')!).getByRole('button', { name: '全选' }))
    expect(selected()).toEqual(['x.txt', 'y.txt'])
  })

  it("a touch long press on the blank area opens the folder menu as a sheet, without the phone table's missing date column", async () => {
    await page()
    const ev = createEvent.contextMenu(document.querySelector('.ft-body')!)
    Object.defineProperty(ev, 'pointerType', { value: 'touch' })
    fireEvent(document.querySelector('.ft-body')!, ev)
    expect(screen.getByRole('menu').classList.contains('sheet')).toBe(true)
    expect(labels()).toContain('全选')
    expect(labels()).not.toContain('显示创建日期')
  })

  it('a blank-area contextmenu with empty pointerType after touch pointerdown still opens a sheet (iOS/Firefox/WeChat)', async () => {
    await page()
    const body = document.querySelector('.ft-body')!
    fireEvent.pointerDown(body, touch)
    const ev = createEvent.contextMenu(body)
    fireEvent(body, ev)
    expect(screen.getByRole('menu').classList.contains('sheet')).toBe(true)
  })

  it('a right click there on the desktop keeps the anchored menu with the date column switch', async () => {
    await page(false)
    fireEvent.contextMenu(document.querySelector('.ft-body')!)
    expect(screen.getByRole('menu').classList.contains('sheet')).toBe(false)
    expect(labels()).toContain('显示创建日期')
  })
})

describe('menus and the page underneath on touch', () => {
  it('Back closes an open sheet: its items no longer act on the folder that was left', async () => {
    await page()
    dispatchSel({ t: 'click', name: 'x.txt' })
    setTouchSelecting(true)
    fireEvent.click(within(document.querySelector<HTMLElement>('.selbar')!).getByRole('button', { name: '更多' }))
    expect(screen.getByRole('menu')).toBeTruthy()
    history.back()
    await screen.findByText('1.txt')
    expect(location.pathname).toBe('/')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it("a double tap on a folder opens the folder only: its second tap leaves alone the row that has come up under it", async () => {
    await page()
    history.back()
    await screen.findByText('1.txt')
    expect(location.pathname).toBe('/')
    tap(row('a')) // /a is cached: its rows are there at once
    expect(location.pathname).toBe('/a')
    tap(row('x.txt'))
    await new Promise((r) => setTimeout(r, 20))
    expect(location.pathname).toBe('/a')
    expect(document.querySelector('.vw')).toBeNull()
  })

  it('新增 opens a sheet on narrow screens whose scrim dismisses without opening a row; on wide touch an outside tap dismisses the dropdown', async () => {
    await page()
    fireEvent.click(screen.getByRole('button', { name: '新增' }))
    expect(screen.getByRole('menu').classList.contains('sheet')).toBe(true)
    fireEvent.click(document.querySelector('.sheet-scrim')!)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(location.pathname).toBe('/a')
    expect(selected()).toEqual([])
    cleanup()
    initViewport(undefined)
    await page(false)
    fireEvent.click(screen.getByRole('button', { name: '新增' }))
    expect(screen.getByRole('menu').classList.contains('sheet')).toBe(false)
    tap(row('x.txt'))
    expect(screen.queryByRole('menu')).toBeNull()
    expect(location.pathname).toBe('/a')
    expect(selected()).toEqual([])
  })
})

describe('⋯ → 全选 with nothing to select keeps multi-select off (T15 carry-over, R2)', () => {
  afterEach(() => setFilterText(''))

  it('in an empty folder: no mode, no selection bar', async () => {
    const listed = api.fsList.getMockImplementation()!
    api.fsList.mockImplementation(async (a: { path: string }) =>
      a.path === '/a' ? { code: 200, message: '', data: { content: [], total: 0, readme: '', header: '', write: true, provider: 'Local' } } : listed(a),
    )
    useNarrow()
    render(() => <FilePage />)
    await screen.findByText('这个文件夹是空的')
    fireEvent.click(toolbarMore())
    fireEvent.click(within(screen.getByRole('menu')).getByText('全选'))
    expect(screen.queryByRole('menu')).toBeNull()
    expect(touchSelecting()).toBe(false)
    expect(document.querySelector('.selbar')).toBeNull()
  })

  it('in a folder filtered down to nothing: once the filter is cleared, a tap still opens', async () => {
    await page()
    setFilterText('zzz')
    await waitFor(() => expect(screen.queryByText('x.txt')).toBeNull())
    fireEvent.click(toolbarMore())
    fireEvent.click(within(screen.getByRole('menu')).getByText('全选'))
    expect(touchSelecting()).toBe(false)
    setFilterText('')
    tap(await screen.findByText('x.txt'))
    expect(selected()).toEqual([])
    expect(location.pathname).toBe('/a/x.txt')
  })
})

import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const api = vi.hoisted(() => ({ fsList: vi.fn(), fsGet: vi.fn(), fsDirs: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
const cfg = vi.hoisted(() => ({ settings: {} as Record<string, string> }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => ({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }),
  can: () => true,
  token: () => 'tok',
  setting: (k: string) => cfg.settings[k] ?? '',
  settingNum: (k: string, f: number) => (cfg.settings[k] ? Number(cfg.settings[k]) : f),
}))
vi.mock('~/ui/Markdown', () => ({ Markdown: (p: { source: string }) => <div class="md"><h2>{p.source}</h2><a href="https://example.com/docs">docs</a></div> }))

import { FilePage } from '~/pages/files/FilePage'
import { setPref } from '~/state/prefs'
import { initRouter } from '~/state/router'
import { resetAccount } from '~/state/session'
import { dispatchSel, sel } from '~/state/selection'
import { closeMenu } from '~/ui/Menu'

const file = (name: string): Obj => ({ name, size: 5, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: 4 })

beforeEach(() => {
  resetAccount() // no selection or cursor left from the test before
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  cfg.settings = {}
  api.fsList.mockResolvedValue({
    code: 200, message: '',
    data: { content: ['x.txt', 'y.txt', 'z.txt'].map(file), total: 3, readme: 'README', header: 'HEADER', write: true, provider: 'Local' },
  })
  api.fsDirs.mockResolvedValue({ code: 200, message: '', data: [] })
  api.fsGet.mockResolvedValue({ code: 200, message: '', data: { ...file('a'), is_dir: true, raw_url: '', readme: '', header: '', provider: 'Local', related: null } })
  history.replaceState(null, '', '/a')
  initRouter('/')
})
afterEach(() => {
  cleanup()
  closeMenu()
  dispatchSel({ t: 'clear' })
  setPref('view', 'list')
  vi.restoreAllMocks()
})

const grid = () => screen.getByRole('grid')
const selected = () => [...sel().selected].sort()
const menuLabels = () => [...screen.getByRole('menu').querySelectorAll('.menu-label')].map((l) => l.textContent)
const key = (k: string, o: object = {}) => fireEvent.keyDown(grid(), { key: k, ...o })

describe('the Menu key / Shift+F10 on the focused list (F40)', () => {
  it('opens the item menu for the selection and keeps it, anchored at the cursor row, first item highlighted', async () => {
    render(() => <FilePage />)
    await screen.findByText('z.txt')
    grid().focus()
    key('ArrowDown')
    key('ArrowDown', { shiftKey: true })
    expect(selected()).toEqual(['x.txt', 'y.txt'])
    expect(fireEvent.contextMenu(grid())).toBe(false) // the browser's own menu stays away
    expect(selected()).toEqual(['x.txt', 'y.txt'])
    expect(menuLabels()).toContain('剪切')
    expect(menuLabels()).not.toContain('新建文件夹')
    const m = screen.getByRole('menu')
    expect(m.querySelector('.menu-item.active')).not.toBeNull()
    expect(document.activeElement).toBe(m)
  })

  it('with the cursor off the selection, the selection still decides; with no selection the cursor row gets the menu', async () => {
    render(() => <FilePage />)
    await screen.findByText('z.txt')
    grid().focus()
    key('ArrowDown') // x selected
    key('ArrowDown', { ctrlKey: true }) // cursor to y, selection kept
    fireEvent.contextMenu(grid())
    expect(selected()).toEqual(['x.txt'])
    expect(menuLabels()).toContain('重命名')
    closeMenu()
    key('Escape') // nothing selected, the cursor stays on y
    expect(selected()).toEqual([])
    fireEvent.contextMenu(grid())
    expect(selected()).toEqual(['y.txt'])
    expect(menuLabels()).toContain('重命名')
  })

  it('with neither, it is the folder menu', async () => {
    render(() => <FilePage />)
    await screen.findByText('z.txt')
    grid().focus()
    fireEvent.contextMenu(grid())
    expect(menuLabels()).toContain('新建文件夹')
  })

  it('the grid view does the same', async () => {
    setPref('view', 'grid')
    render(() => <FilePage />)
    await screen.findByText('z.txt')
    grid().focus()
    key('ArrowRight')
    fireEvent.contextMenu(grid())
    expect(selected()).toEqual(['x.txt'])
    expect(menuLabels()).toContain('剪切')
  })
})

describe('the list grid holds rows only (F45)', () => {
  for (const view of ['list', 'grid'] as const) {
    it(`${view}: the header text, the readme and 加载更多 sit in the scroll area beside the grid, not in it`, async () => {
      cfg.settings = { pagination_type: 'load_more', default_page_size: '3' }
      api.fsList.mockResolvedValue({
        code: 200, message: '',
        data: { content: ['x.txt', 'y.txt', 'z.txt'].map(file), total: 4, readme: 'README', header: 'HEADER', write: true, provider: 'Local' },
      })
      setPref('view', view)
      render(() => <FilePage />)
      await screen.findByText('z.txt')
      await screen.findByText('README')
      const g = grid()
      const scroller = g.closest('.vlist')!
      for (const el of [screen.getByText('HEADER'), screen.getByText('README'), screen.getByRole('button', { name: '加载更多' }), ...screen.getAllByRole('link', { name: 'docs' })]) {
        expect(g.contains(el), el.textContent!).toBe(false)
        expect(scroller.contains(el), el.textContent!).toBe(true) // still scrolls with the files (spec §8)
      }
      expect(g.querySelector('.rm-box, h1, h2, h3, section')).toBeNull()
      for (const el of g.querySelectorAll('button, a, input')) expect(el.closest('[role=row]')).not.toBeNull()
    })
  }

  it('a press on the area around the grid (blank space, readme text) still gives the list its keys', async () => {
    render(() => <FilePage />)
    await screen.findByText('README')
    const around = grid().closest<HTMLElement>('.fv')!
    expect(around.tabIndex).toBe(-1) // a click can land there, Tab cannot
    around.focus()
    expect(document.activeElement).toBe(grid())
    key('ArrowDown')
    expect(selected()).toEqual(['x.txt'])
  })

  it('a press on the readme text: focus waits until the press is over (moving it mid-press stops Chrome selecting text)', async () => {
    render(() => <FilePage />)
    const text = await screen.findByText('README')
    const around = grid().closest<HTMLElement>('.fv')!
    fireEvent.pointerDown(text, { pointerType: 'mouse' })
    around.focus() // what the browser does with the press: the nearest ancestor that can take focus
    expect(document.activeElement).toBe(around)
    fireEvent.pointerUp(text, { pointerType: 'mouse' })
    expect(document.activeElement).toBe(grid())
  })

  it('a click on the blank area clears the selection and right-click there is the folder menu', async () => {
    render(() => <FilePage />)
    await screen.findByText('README')
    fireEvent.click(screen.getByText('x.txt'))
    expect(selected()).toEqual(['x.txt'])
    const around = grid().closest<HTMLElement>('.fv')!
    fireEvent.click(around)
    expect(selected()).toEqual([])
    expect(fireEvent.contextMenu(around)).toBe(false)
    expect(menuLabels()).toContain('新建文件夹')
  })
})

it('focus home after a dialog is the list grid', async () => {
  render(() => <FilePage />)
  await screen.findByText('z.txt')
  await waitFor(() => expect(grid()).toBeTruthy())
  const { returnFocus } = await import('~/ui/focus')
  returnFocus(null)
  expect(document.activeElement).toBe(grid())
})

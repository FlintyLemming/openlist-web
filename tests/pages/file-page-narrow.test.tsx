import { cleanup, fireEvent, render, screen, waitFor, within } from '@solidjs/testing-library'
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
import { setTouchSelecting, touchSelecting } from '~/pages/files/touch'
import { initRouter, navigate } from '~/state/router'
import { dispatchSel } from '~/state/selection'
import { initViewport } from '~/state/viewport'
import { closeMenu } from '~/ui/Menu'
import { useNarrow } from '../viewport'

const file = (name: string): Obj => ({ name, size: 5, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: 4 })

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  // '/' holds the folder a and 1.txt; any other folder one file named after its path's length.
  api.fsList.mockImplementation(async ({ path: p }: { path: string }) => {
    const content = p === '/' ? [{ ...file('a'), is_dir: true }, file('1.txt')] : [file(`${p.length}.txt`)]
    return { code: 200, message: '', data: { content, total: content.length, readme: '', header: '', write: true, provider: 'Local' } }
  })
  api.fsDirs.mockResolvedValue({ code: 200, message: '', data: [{ name: 'a' }] })
  api.fsGet.mockImplementation(async () => ({ code: 200, message: '', data: { ...file('a'), is_dir: true, raw_url: '', readme: '', header: '', provider: 'Local', related: null } }))
  history.replaceState(null, '', '/a')
  initRouter('/')
})
afterEach(() => {
  cleanup()
  closeMenu()
  setTouchSelecting(false)
  initViewport(undefined)
  vi.restoreAllMocks()
})

const hamburger = () => screen.getByRole('button', { name: '打开文件夹树' })
const drawer = () => screen.queryByRole('dialog', { name: '文件夹' })

describe('FilePage on a phone: the folder tree is a drawer (spec §15)', () => {
  it('has no side panel; the menu button opens the tree, and picking a folder closes it and goes there', async () => {
    useNarrow()
    render(() => <FilePage />)
    await screen.findByText('2.txt')
    expect(document.querySelector('.side')).toBeNull()
    expect(document.querySelector('.fp-split')).toBeNull()
    expect(drawer()).toBeNull()
    fireEvent.click(hamburger())
    expect(hamburger().getAttribute('aria-expanded')).toBe('true')
    const d = drawer()!
    expect(d.contains(document.activeElement)).toBe(true)
    fireEvent.click(within(d).getByText('全部文件'))
    expect(drawer()).toBeNull()
    expect(location.pathname).toBe('/')
    await screen.findByText('1.txt')
  })

  it('Esc closes it and the focus goes back to the menu button', async () => {
    useNarrow()
    render(() => <FilePage />)
    await screen.findByText('2.txt')
    hamburger().focus()
    fireEvent.click(hamburger())
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(drawer()).toBeNull()
    expect(document.activeElement).toBe(hamburger())
  })

  it('widening the window closes the drawer and brings the side panel back', async () => {
    const mm = useNarrow()
    render(() => <FilePage />)
    await screen.findByText('2.txt')
    fireEvent.click(hamburger())
    expect(drawer()).not.toBeNull()
    mm.set(false)
    await waitFor(() => expect(drawer()).toBeNull())
    expect(document.querySelector('.side')).not.toBeNull()
  })

  it('narrowing again after that keeps it closed (it does not come back by itself)', async () => {
    const mm = useNarrow()
    render(() => <FilePage />)
    await screen.findByText('2.txt')
    fireEvent.click(hamburger())
    mm.set(false)
    await waitFor(() => expect(drawer()).toBeNull())
    mm.set(true)
    await waitFor(() => expect(screen.queryByRole('button', { name: '打开文件夹树' })).not.toBeNull())
    expect(drawer()).toBeNull()
    expect(hamburger().getAttribute('aria-expanded')).toBe('false')
  })

  it("any navigation closes it, such as the phone's own back gesture", async () => {
    useNarrow()
    render(() => <FilePage />)
    await screen.findByText('2.txt')
    fireEvent.click(hamburger())
    expect(drawer()).not.toBeNull()
    navigate('/')
    await screen.findByText('1.txt')
    expect(drawer()).toBeNull()
    expect(hamburger().getAttribute('aria-expanded')).toBe('false')
  })

  it('the desktop page keeps its side panel and no menu button', async () => {
    render(() => <FilePage />)
    await screen.findByText('2.txt')
    expect(document.querySelector('.side')).not.toBeNull()
    expect(screen.queryByRole('button', { name: '打开文件夹树' })).toBeNull()
  })
})

describe('FilePage in touch multi-select (spec §8.4)', () => {
  const selected = () => [...document.querySelectorAll('.ft [role="row"][aria-selected="true"]')].map((r) => r.querySelector('a')?.textContent)

  it('the selection bar stands in for the status bar: count, 全选, 更多 as a sheet, and × to end', async () => {
    render(() => <FilePage />)
    await screen.findByText('2.txt')
    dispatchSel({ t: 'click', name: '2.txt' })
    setTouchSelecting(true)
    const bar = document.querySelector<HTMLElement>('.selbar')!
    expect(bar.textContent).toContain('已选择 1 个项目（5 B）')
    expect(document.querySelector('.stat')).toBeNull()
    fireEvent.click(within(bar).getByRole('button', { name: '更多' }))
    const menu = screen.getByRole('menu')
    expect(menu.classList.contains('sheet')).toBe(true)
    expect(within(menu).getAllByRole('menuitem').map((m) => m.querySelector('.menu-label')!.textContent)).toContain('删除')
    closeMenu()
    fireEvent.click(within(bar).getByRole('button', { name: '取消' }))
    expect(selected()).toEqual([])
    expect(touchSelecting()).toBe(false)
    expect(document.querySelector('.stat')).not.toBeNull()
  })

  it('ends with the folder, even when the next listing starts with a selection (the folder just left)', async () => {
    render(() => <FilePage />)
    await screen.findByText('2.txt')
    dispatchSel({ t: 'click', name: '2.txt' })
    setTouchSelecting(true)
    fireEvent.keyDown(document.querySelector('.ft')!, { key: 'Backspace' })
    await screen.findByText('1.txt')
    await waitFor(() => expect(selected()).toEqual(['a']))
    expect(touchSelecting()).toBe(false)
    expect(document.querySelector('.selbar')).toBeNull()
  })
})

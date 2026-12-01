import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData, Obj } from '~/api/types'

// F22: paged folders (pagination_type load_more / auto_load_more / pagination). The viewer counts the whole folder and
// ←/→ go on past the files loaded so far.
const api = vi.hoisted(() => ({ fsGet: vi.fn(), fsList: vi.fn(), fsDirs: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
const settings = vi.hoisted(() => ({ map: {} as Record<string, string> }))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  setting: (k: string) => settings.map[k] ?? '',
  settingNum: (k: string, d: number) => (settings.map[k] ? Number(settings.map[k]) : d),
  me: () => ({ id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }),
  can: () => true,
  token: () => 'tok',
}))

import { FilePage } from '~/pages/files/FilePage'
import { Viewer } from '~/pages/viewer/Viewer'
import { dir } from '~/state/files'
import { initRouter } from '~/state/router'

const obj = (name: string, is_dir = false): Obj => ({ name, size: 5, is_dir, modified: '', created: '', sign: 'sg', thumb: '', type: 0 })
const got = (name: string): FsGetData => ({ ...obj(name, !name.includes('.')), raw_url: `http://h/p/a/${name}`, readme: '', header: '', provider: 'Local', related: null })
/** The folder /a as the server pages it. */
let all: Obj[] = []

beforeEach(() => {
  settings.map = { pagination_type: 'load_more', default_page_size: '2' }
  all = ['a.bin', 'b.bin', 'c.bin', 'd.bin', 'e.bin'].map((n) => obj(n))
  api.fsList.mockImplementation(async ({ page, perPage }: { page: number; perPage: number }) => {
    const content = perPage > 0 ? all.slice((page - 1) * perPage, page * perPage) : all
    return { code: 200, message: '', data: { content, total: all.length, readme: '', header: '', write: true, provider: 'Local' } }
  })
  api.fsDirs.mockResolvedValue({ code: 200, message: '', data: [] })
  api.fsGet.mockImplementation(async (p: string) => ({ code: 200, message: '', data: got(p.slice(p.lastIndexOf('/') + 1)) }))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function show(path: string) {
  const [p, setP] = createSignal(path)
  const onSwitch = vi.fn((to: string) => setP(to))
  render(() => <Viewer path={p()} writable onSwitch={onSwitch} onClose={vi.fn()} />)
  return { onSwitch, root: () => screen.getByRole('dialog') }
}
const counter = () => document.querySelector('.vw-ix')?.textContent

describe('load more (and auto load more)', () => {
  it('counts the whole folder and → at the last loaded file loads the next page and steps onto it', async () => {
    await dir.open('/a', { refresh: true })
    expect(dir.data()?.allObjs.map((o) => o.name)).toEqual(['a.bin', 'b.bin'])
    const { onSwitch, root } = show('/a/b.bin')
    expect(counter()).toBe('2 / 5')
    expect(screen.getByRole('button', { name: '下一个' })).toBeTruthy()
    fireEvent.keyDown(root(), { key: 'ArrowRight' })
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith('/a/c.bin', undefined))
    expect(api.fsList).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, perPage: 2 }))
    await waitFor(() => expect(counter()).toBe('3 / 5'))
  })

  it('the next arrow does the same, and the counter is exact once everything is in', async () => {
    settings.map.pagination_type = 'auto_load_more'
    await dir.open('/a', { refresh: true })
    show('/a/b.bin')
    fireEvent.click(screen.getByRole('button', { name: '下一个' }))
    await waitFor(() => expect(counter()).toBe('3 / 5'))
    fireEvent.click(screen.getByRole('button', { name: '下一个' }))
    await waitFor(() => expect(counter()).toBe('4 / 5'))
    fireEvent.click(screen.getByRole('button', { name: '下一个' }))
    await waitFor(() => expect(counter()).toBe('5 / 5'))
    expect(dir.data()?.hasMore).toBe(false)
    expect(screen.queryByRole('button', { name: '下一个' })).toBeNull()
  })

  it('a swipe to the left at the last loaded file does it too', async () => {
    await dir.open('/a', { refresh: true })
    const { onSwitch } = show('/a/b.bin')
    const stage = document.querySelector('.vw-stage')!
    const at = (x: number) => [{ clientX: x, clientY: 100 }]
    const ev = (type: string, touches: unknown[], changed: unknown[]) => {
      const e = new Event(type, { bubbles: true })
      Object.defineProperties(e, { touches: { value: touches }, changedTouches: { value: changed } })
      return e
    }
    stage.dispatchEvent(ev('touchstart', at(300), at(300)))
    stage.dispatchEvent(ev('touchend', [], at(100)))
    await waitFor(() => expect(onSwitch).toHaveBeenCalledWith('/a/c.bin', undefined))
  })
})

describe('pagination', () => {
  beforeEach(() => {
    settings.map.pagination_type = 'pagination'
  })

  it('counts from the pages before, and ←/→ at either end of the page turn the page', async () => {
    await dir.open('/a', { page: 2, refresh: true })
    const { onSwitch, root } = show('/a/c.bin')
    expect(counter()).toBe('3 / 5')
    expect(screen.getByRole('button', { name: '上一个' })).toBeTruthy()
    fireEvent.keyDown(root(), { key: 'ArrowLeft' })
    await waitFor(() => expect(onSwitch).toHaveBeenLastCalledWith('/a/b.bin', 1))
    expect(dir.data()?.page).toBe(1)
    await waitFor(() => expect(counter()).toBe('2 / 5'))
    fireEvent.keyDown(root(), { key: 'ArrowRight' })
    await waitFor(() => expect(onSwitch).toHaveBeenLastCalledWith('/a/c.bin', 2))
    fireEvent.keyDown(root(), { key: 'ArrowRight' }) // d.bin, on the same page
    await waitFor(() => expect(onSwitch).toHaveBeenLastCalledWith('/a/d.bin'))
    fireEvent.keyDown(root(), { key: 'ArrowRight' })
    await waitFor(() => expect(onSwitch).toHaveBeenLastCalledWith('/a/e.bin', 3))
    await waitFor(() => expect(counter()).toBe('5 / 5'))
    expect(screen.queryByRole('button', { name: '下一个' })).toBeNull()
  })

  it('a page with folders only is passed over', async () => {
    all = [obj('a.bin'), obj('b.bin'), obj('x', true), obj('y', true), obj('e.bin')]
    await dir.open('/a', { refresh: true })
    const { onSwitch, root } = show('/a/b.bin')
    fireEvent.keyDown(root(), { key: 'ArrowRight' })
    await waitFor(() => expect(onSwitch).toHaveBeenLastCalledWith('/a/e.bin', 3))
  })
})

describe('on the file page', () => {
  beforeEach(() => {
    settings.map.pagination_type = 'pagination'
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
    history.replaceState(null, '', '/a?page=2')
    initRouter('/')
  })

  it("the address follows the page the file is on, and closing lands on that page's listing with the file selected", async () => {
    render(() => <FilePage />)
    fireEvent.dblClick(await screen.findByText('d.bin'))
    await waitFor(() => expect(document.querySelector('.vw-name')?.textContent).toBe('d.bin'))
    expect(location.pathname + location.search).toBe('/a/d.bin?page=2')
    fireEvent.keyDown(document.querySelector('.vw')!, { key: 'ArrowRight' })
    await waitFor(() => expect(document.querySelector('.vw-name')?.textContent).toBe('e.bin'))
    expect(location.pathname + location.search).toBe('/a/e.bin?page=3')
    fireEvent.keyDown(document.querySelector('.vw')!, { key: 'Escape' })
    await waitFor(() => expect(document.querySelector('.vw')).toBeNull())
    expect(location.pathname + location.search).toBe('/a?page=3')
    await waitFor(() => expect(document.querySelector('.ft [role="row"][aria-selected="true"]')?.textContent).toContain('e.bin'))
  })
})

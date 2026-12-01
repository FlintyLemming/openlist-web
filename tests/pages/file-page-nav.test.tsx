import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const api = vi.hoisted(() => ({ fsList: vi.fn(), fsGet: vi.fn(), fsDirs: vi.fn(), fsRename: vi.fn() }))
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

import { FilePage } from '~/pages/files/FilePage'
import { initRouter, loc } from '~/state/router'
import { sel } from '~/state/selection'
import { closeMenu } from '~/ui/Menu'

const item = (name: string): Obj => ({ name, size: 5, is_dir: !name.includes('.'), modified: '', created: '', sign: 'sg', thumb: '', type: 4 })
/** The folders on the server: path → names. */
let tree: Record<string, string[]> = {}
let held: Promise<void> | null = null

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  cfg.settings = {}
  held = null
  tree = { '/': ['a'], '/a': ['b', 'x.txt'], '/a/b': ['y.txt'] }
  api.fsList.mockImplementation(async (o: { path: string; page: number; perPage: number }) => {
    if (held) await held
    const all = tree[o.path]
    if (!all) return { code: 500, message: 'failed get objs: not a folder', data: null }
    const content = o.perPage ? all.slice((o.page - 1) * o.perPage, o.page * o.perPage) : all
    return { code: 200, message: '', data: { content: content.length ? content.map(item) : null, total: all.length, readme: '', header: '', write: true, provider: 'Local' } }
  })
  api.fsDirs.mockResolvedValue({ code: 200, message: '', data: [] })
  api.fsGet.mockImplementation(async (p: string) => ({ code: 200, message: '', data: { ...item(p.slice(p.lastIndexOf('/') + 1)), raw_url: '', readme: '', header: '', provider: 'Local', related: null } }))
  api.fsRename.mockImplementation(async (p: string, name: string) => {
    const d = p.slice(0, p.lastIndexOf('/')) || '/'
    tree[d] = tree[d]!.map((n) => (n === p.slice(p.lastIndexOf('/') + 1) ? name : n))
    return { code: 200, message: '', data: null }
  })
})
afterEach(() => {
  cleanup()
  closeMenu()
  for (const d of document.querySelectorAll('[role=dialog]')) fireEvent.keyDown(d, { key: 'Escape' })
  vi.restoreAllMocks()
})

function at(path: string) {
  history.replaceState(null, '', path)
  initRouter('/')
  render(() => <FilePage />)
}
const rows = () => [...document.querySelectorAll('.ft-row .ft-name, .ft-row [class*=name]')].map((r) => r.textContent)

describe('a direct link whose first look-up fails (F37)', () => {
  it('shows the failure with 重试, which asks again and opens the file', async () => {
    api.fsGet.mockResolvedValueOnce({ code: 0, message: '无法连接到服务器', data: null })
    at('/a/x.txt')
    await screen.findByText(/无法打开此位置/)
    expect(api.fsList.mock.calls.some(([o]) => o.path === '/a/x.txt')).toBe(false) // never listed as a folder
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    await waitFor(() => expect(api.fsList.mock.calls.some(([o]) => o.path === '/a')).toBe(true))
    expect(api.fsGet).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/无法打开此位置/)).toBeNull()
  })
})

describe('pagination: a page past the end (F14)', () => {
  it('goes to the last page instead of saying the folder is empty', async () => {
    cfg.settings = { pagination_type: 'pagination', default_page_size: '2' }
    tree['/big'] = ['1.txt', '2.txt', '3.txt', '4.txt', '5.txt']
    at('/big?page=7')
    const n = history.length
    await waitFor(() => expect(loc().query.get('page')).toBe('3'))
    await screen.findByText('5.txt')
    expect(history.length).toBe(n) // replaced, not pushed
    expect(screen.queryByText('这个文件夹是空的')).toBeNull()
  })
})

describe('the address row 刷新 (F15)', () => {
  it('re-lists in place like the menu 刷新: loaded pages, rows and the list itself stay', async () => {
    cfg.settings = { pagination_type: 'load_more', default_page_size: '2' }
    tree['/m'] = ['1.txt', '2.txt', '3.txt', '4.txt', '5.txt']
    at('/m')
    await screen.findByText('2.txt')
    fireEvent.click(screen.getByRole('button', { name: '加载更多' }))
    await screen.findByText('4.txt')
    const table = document.querySelector('.ft')
    let release!: () => void
    held = new Promise((r) => (release = r))
    fireEvent.click(screen.getByRole('button', { name: '刷新' }))
    expect(document.querySelector('.ft')).toBe(table) // no spinner while it loads
    release()
    await waitFor(() => expect(api.fsList).toHaveBeenLastCalledWith(expect.objectContaining({ path: '/m', page: 1, perPage: 4, refresh: true }), expect.anything()))
    expect(document.querySelector('.ft')).toBe(table)
    expect(screen.getByText('4.txt')).toBeTruthy()
  })
})

describe('after F2, the renamed item is scrolled into view (F17)', () => {
  it('a name that sorts below the fold', async () => {
    tree['/many'] = Array.from({ length: 300 }, (_, i) => `f${String(i + 1).padStart(3, '0')}.txt`)
    at('/many')
    fireEvent.click(await screen.findByText('f001.txt'))
    fireEvent.keyDown(document.querySelector('.ft')!, { key: 'F2' })
    const input = await waitFor(() => document.querySelector<HTMLInputElement>('[role=dialog] input')!)
    fireEvent.input(input, { target: { value: 'zzz.txt' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect([...sel().selected]).toEqual(['zzz.txt']))
    await waitFor(() => expect(document.querySelector('.ft-body')!.scrollTop).toBeGreaterThan(0))
    expect(document.querySelector('.ft-row.sel')?.textContent).toContain('zzz.txt')
  })
})

describe('上一级 in the address row (F18)', () => {
  it('selects the folder it came from, as Backspace does', async () => {
    at('/a/b')
    await screen.findByText('y.txt')
    fireEvent.click(screen.getByRole('button', { name: '上一级' }))
    await screen.findByText('x.txt')
    expect(loc().path).toBe('/a')
    expect([...sel().selected]).toEqual(['b'])
  })
})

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
vi.mock('~/ui/Markdown', () => ({ Markdown: (p: { source: string }) => <div class="md"><p>{p.source}</p></div> }))

import { FilePage } from '~/pages/files/FilePage'
import { setPref } from '~/state/prefs'
import { initRouter } from '~/state/router'
import { dispatchSel, sel } from '~/state/selection'
import { resetAccount } from '~/state/session'
import { confirmDialog } from '~/ui/Dialog'
import { closeMenu } from '~/ui/Menu'

const file = (name: string): Obj => ({ name, size: 1024, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: 4 })

function fireCtrlA(target: EventTarget = window, extra: KeyboardEventInit = {}) {
  const ev = new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true, ...extra })
  target.dispatchEvent(ev)
  return ev
}

beforeEach(() => {
  resetAccount()
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  cfg.settings = {}
  api.fsList.mockResolvedValue({
    code: 200,
    message: '',
    data: { content: [file('a.txt'), file('b.txt'), file('c.txt')], total: 3, readme: 'README BODY', header: '', write: true, provider: 'Local' },
  })
  api.fsDirs.mockResolvedValue({ code: 200, message: '', data: [] })
  api.fsGet.mockResolvedValue({
    code: 200,
    message: '',
    data: { ...file('dir'), is_dir: true, raw_url: '', readme: '', header: '', provider: 'Local', related: null },
  })
  history.replaceState(null, '', '/dir')
  initRouter('/')
})

afterEach(() => {
  cleanup()
  closeMenu()
  dispatchSel({ t: 'clear' })
  setPref('view', 'list')
  getSelection()?.removeAllRanges()
  vi.restoreAllMocks()
})

describe('page-level Ctrl/⌘+A and view ergonomics on FilePage', () => {
  it('selects all files when focus is on document.body (no grid click needed) and focuses the list', async () => {
    render(() => <FilePage />)
    await screen.findByText('a.txt')
    ;(document.activeElement as HTMLElement | null)?.blur()
    expect(document.activeElement).toBe(document.body)

    const ev = fireCtrlA(window)
    expect(ev.defaultPrevented).toBe(true)
    expect([...sel().selected].sort()).toEqual(['a.txt', 'b.txt', 'c.txt'])
    expect(document.activeElement).toBe(document.querySelector('.ft'))
  })

  it('works in grid view and Segmented buttons prevent focus steal on mousedown', async () => {
    render(() => <FilePage />)
    await screen.findByText('a.txt')
    const gridBtn = screen.getByRole('button', { name: '网格' })
    const md = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    gridBtn.dispatchEvent(md)
    expect(md.defaultPrevented).toBe(true)

    fireEvent.click(gridBtn)
    await screen.findByText('a.txt')
    ;(document.activeElement as HTMLElement | null)?.blur()
    const ev = fireCtrlA(window)
    expect(ev.defaultPrevented).toBe(true)
    expect([...sel().selected].sort()).toEqual(['a.txt', 'b.txt', 'c.txt'])
    expect(document.activeElement).toBe(document.querySelector('.fg'))
  })

  it('skips page-level Ctrl+A inside SearchBox, PasswordPrompt, Announcement, README, Dialog, Menu, and Viewer', async () => {
    cfg.settings = { announcement: 'Site announcement text' }
    render(() => <FilePage />)
    await screen.findByText('a.txt')
    await screen.findByText('Site announcement text')

    // SearchBox input
    const searchInput = screen.getByRole('combobox')
    searchInput.focus()
    expect(fireCtrlA(searchInput).defaultPrevented).toBe(false)
    expect(sel().selected.size).toBe(0)
    searchInput.blur()

    // Announcement text selection
    const ann = document.querySelector('.ann')!
    expect(fireCtrlA(ann).defaultPrevented).toBe(false)
    const r = document.createRange()
    r.selectNodeContents(ann)
    getSelection()!.removeAllRanges()
    getSelection()!.addRange(r)
    expect(fireCtrlA(window).defaultPrevented).toBe(false)
    getSelection()!.removeAllRanges()
    expect(sel().selected.size).toBe(0)

    // Ctrl+Shift+A and Ctrl+Alt+A are ignored at page level
    expect(fireCtrlA(window, { shiftKey: true }).defaultPrevented).toBe(false)
    expect(fireCtrlA(window, { altKey: true }).defaultPrevented).toBe(false)
    expect(sel().selected.size).toBe(0)

    // Open modal dialog blocks page-level Ctrl+A
    const dlgPromise = confirmDialog({ title: 'Test', message: 'msg' })
    await screen.findByRole('dialog', { name: 'Test' })
    expect(fireCtrlA(window).defaultPrevented).toBe(false)
    expect(sel().selected.size).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    await dlgPromise

    // Open toolbar menu blocks page-level Ctrl+A
    fireEvent.click(screen.getByRole('button', { name: '新增' }))
    expect(screen.getByRole('menu')).toBeTruthy()
    expect(fireCtrlA(window).defaultPrevented).toBe(false)
    expect(sel().selected.size).toBe(0)
    closeMenu()

    // Open viewer blocks page-level Ctrl+A
    api.fsGet.mockImplementation(async (p: string) => ({
      code: 200,
      message: '',
      data: { ...file(p.slice(p.lastIndexOf('/') + 1)), is_dir: p === '/dir', raw_url: 'http://h/p/a', readme: '', header: '', provider: 'Local', related: null },
    }))
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode('hello').buffer })))
    try {
      fireEvent.dblClick(screen.getByText('a.txt'))
      await waitFor(() => expect(document.querySelector('.vw')).not.toBeNull())
      dispatchSel({ t: 'clear' })
      expect(fireCtrlA(window).defaultPrevented).toBe(false)
      expect(sel().selected.size).toBe(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('skips page-level Ctrl+A when folder is locked behind PasswordPrompt or empty', async () => {
    api.fsList.mockResolvedValueOnce({ code: 403, message: 'password is incorrect', data: null })
    const { unmount } = render(() => <FilePage />)
    await screen.findByText('此文件夹需要密码')
    expect(fireCtrlA(window).defaultPrevented).toBe(false)
    expect(sel().selected.size).toBe(0)
    unmount()

    resetAccount()
    api.fsList.mockResolvedValueOnce({
      code: 200,
      message: '',
      data: { content: [], total: 0, readme: '', header: '', write: true, provider: 'Local' },
    })
    render(() => <FilePage />)
    await screen.findByText('这个文件夹是空的')
    expect(fireCtrlA(window).defaultPrevented).toBe(false)
    expect(sel().selected.size).toBe(0)
  })
})

describe('load_more pagination hint and master checkbox sync on FilePage', () => {
  it('shows loaded-items hint when all loaded items are selected, then shifts to indeterminate after Load More', async () => {
    cfg.settings = { pagination_type: 'load_more', default_page_size: '2' }
    api.fsList
      .mockResolvedValueOnce({
        code: 200,
        message: '',
        data: { content: [file('1.txt'), file('2.txt')], total: 5, readme: '', header: '', write: true, provider: 'Local' },
      })
      .mockResolvedValueOnce({
        code: 200,
        message: '',
        data: { content: [file('3.txt'), file('4.txt')], total: 5, readme: '', header: '', write: true, provider: 'Local' },
      })

    render(() => <FilePage />)
    await screen.findByText('2.txt')

    const master = screen.getByRole('checkbox', { name: '全选' }) as HTMLInputElement
    fireEvent.click(master)
    expect(master.checked).toBe(true)
    expect(document.querySelector('.stat-hint')?.textContent).toBe('已选当前已加载的 2 项 / 共 5 项')

    // Load next page: newly appended items are unselected -> master becomes indeterminate and hint disappears
    fireEvent.click(screen.getByRole('button', { name: '加载更多' }))
    await screen.findByText('4.txt')
    expect(master.checked).toBe(false)
    expect(master.indeterminate).toBe(true)
    expect(document.querySelector('.stat-hint')).toBeNull()

    // Select all 4 loaded items -> hint updates to 4 of 5
    fireEvent.click(master)
    expect(master.checked).toBe(true)
    expect(document.querySelector('.stat-hint')?.textContent).toBe('已选当前已加载的 4 项 / 共 5 项')
  })
})

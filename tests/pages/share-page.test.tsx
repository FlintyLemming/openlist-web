import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData, FsListData, Obj } from '~/api/types'
import type { PackageSource } from '~/pages/files/package/PackageDialog'

const mocks = vi.hoisted(() => ({
  fsGet: vi.fn(),
  fsList: vi.fn(),
  saveLink: vi.fn(),
  copyLines: vi.fn(),
  packageDownload: vi.fn(),
  bools: { package_download: true, share_preview: false } as Record<string, boolean>,
  strings: { site_title: 'MyNAS' } as Record<string, string>,
}))

vi.mock('~/api/fs', async (orig) => ({
  ...(await orig<object>()),
  fsGet: (...a: unknown[]) => mocks.fsGet(...a),
  fsList: (...a: unknown[]) => mocks.fsList(...a),
}))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => null,
  token: () => 'stale',
  isGuest: () => false,
  setting: (k: string) => mocks.strings[k] ?? '',
  settingBool: (k: string) => !!mocks.bools[k],
}))
vi.mock('~/pages/files/fileOps', async (orig) => ({
  ...(await orig<object>()),
  saveLink: (...a: unknown[]) => mocks.saveLink(...a),
  copyLines: (...a: unknown[]) => mocks.copyLines(...a),
}))
vi.mock('~/pages/files/package/PackageDialog', async (orig) => ({
  ...(await orig<object>()),
  packageDownload: (...a: unknown[]) => mocks.packageDownload(...a),
}))

import SharePage from '~/pages/share/SharePage'
import { locale, setLocale } from '~/i18n'
import { setPref } from '~/state/prefs'
import { initRouter, loc, route } from '~/state/router'
import { closeMenu } from '~/ui/Menu'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const F = (name: string, is_dir = false): Obj => ({
  name,
  size: 123,
  is_dir,
  modified: '2026-12-01T00:00:00Z',
  created: '2026-12-01T00:00:00Z',
  sign: '',
  thumb: '',
  type: 0,
})
const G = (o: Obj, raw_url = ''): FsGetData => ({ ...o, raw_url, readme: '', header: '', provider: 'unknown', related: null })
const listResp = (objs: Obj[], over: Partial<FsListData> = {}) =>
  ok<FsListData>({ content: objs, total: objs.length, readme: '# hi', header: '<b>hdr</b>', write: false, provider: 'unknown', ...over })

function mount(url = '/@s/VBmIstNM') {
  history.replaceState(null, '', url)
  initRouter('/')
  return render(() => <SharePage sid={route().params.sid ?? ''} path={route().params.path ?? '/'} />)
}

beforeAll(async () => {
  await import('~/pages/share/SharePage')
  await import('~/pages/files/package/PackageDialog')
})

beforeEach(() => {
  sessionStorage.clear()
  mocks.bools = { package_download: true, share_preview: false }
  mocks.strings = { site_title: 'MyNAS' }
  mocks.fsGet.mockReset()
  mocks.fsList.mockReset()
  mocks.saveLink.mockReset()
  mocks.copyLines.mockReset().mockResolvedValue(undefined)
  mocks.packageDownload.mockReset().mockResolvedValue(undefined)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
})

afterEach(async () => {
  cleanup()
  closeMenu()
  sessionStorage.clear()
  setPref('view', 'list')
  getSelection()?.removeAllRanges()
  vi.restoreAllMocks()
  await setLocale('zh-CN')
})

describe('SharePage', () => {
  it('uses anonymous requests and never refresh', async () => {
    mocks.fsGet.mockResolvedValue(ok(G(F('影视', true))))
    mocks.fsList.mockResolvedValue(listResp([F('sub', true), F('a.txt')]))
    mount()
    await screen.findByText('a.txt')
    expect(mocks.fsGet.mock.calls[0]!.at(-1)).toEqual({ anonymous: true })
    expect(mocks.fsList.mock.calls[0]!.at(-1)).toEqual({ anonymous: true })
    expect(mocks.fsList.mock.calls[0]![0]).not.toMatchObject({ refresh: true })
  })

  it('shows the simplified top bar: site title, share name, 登录', async () => {
    mocks.fsGet.mockResolvedValue(ok(G(F('影视', true))))
    mocks.fsList.mockResolvedValue(listResp([F('a.txt')]))
    mount()
    await screen.findByText('a.txt')
    expect(screen.getByText('MyNAS')).toBeTruthy()
    expect(screen.getAllByText('影视').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole('button', { name: '登录' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: '文件' })).toBeNull()
    expect(screen.queryByRole('link', { name: '传输' })).toBeNull()
  })

  it('lists the share with its header and readme, without a folder tree', async () => {
    mocks.fsGet.mockResolvedValue(ok(G(F('影视', true))))
    mocks.fsList.mockResolvedValue(listResp([F('sub', true), F('a.txt')]))
    mount()
    await screen.findByText('a.txt')
    expect(screen.queryByRole('button', { name: '显示或隐藏文件夹树' })).toBeNull()
    expect(screen.queryByRole('button', { name: '打开文件夹树' })).toBeNull()
    expect(document.querySelector('.side')).toBeNull()
    expect(screen.getByRole('button', { name: '影视' })).toBeTruthy()
    await waitFor(() => expect(document.querySelector('.rm-head')?.textContent).toContain('hdr'))
    await waitFor(() => expect(document.querySelector('.rm-body')?.textContent).toContain('hi'))
  })

  it('opens a folder by its address inside the share without re-calling fsGet', async () => {
    mocks.fsGet.mockResolvedValue(ok(G(F('影视', true))))
    mocks.fsList
      .mockResolvedValueOnce(listResp([F('sub', true), F('a.txt')]))
      .mockResolvedValueOnce(listResp([F('inside.txt')]))
    mount()
    const row = (await screen.findByText('sub')).closest('[role="row"]')!
    expect(mocks.fsGet).toHaveBeenCalledTimes(1)
    fireEvent.dblClick(row)
    await screen.findByText('inside.txt')
    expect(loc().path).toBe('/@s/VBmIstNM/sub')
    expect(mocks.fsList).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: '/@s/VBmIstNM/sub' }),
      expect.any(AbortSignal),
      { anonymous: true },
    )
    expect(mocks.fsGet).toHaveBeenCalledTimes(1)
  })

  it('downloads a file on double-click through /sd with the code (share_preview off)', async () => {
    sessionStorage.setItem('olw.share', JSON.stringify({ VBmIstNM: 'abc12' }))
    mocks.fsGet.mockResolvedValue(ok(G(F('影视', true))))
    mocks.fsList.mockResolvedValue(listResp([F('a.txt')]))
    mount()
    const row = (await screen.findByText('a.txt')).closest('[role="row"]')!
    fireEvent.dblClick(row)
    expect(mocks.saveLink).toHaveBeenCalledWith('http://localhost:3000/sd/VBmIstNM/a.txt?pwd=abc12', 'a.txt')
  })

  it('复制直链 copies the /sd links of the selected files', async () => {
    sessionStorage.setItem('olw.share', JSON.stringify({ VBmIstNM: 'abc12' }))
    mocks.fsGet.mockResolvedValue(ok(G(F('影视', true))))
    mocks.fsList.mockResolvedValue(listResp([F('a.txt'), F('b.txt')]))
    mount()
    fireEvent.click((await screen.findByText('a.txt')).closest('[role="row"]')!)
    fireEvent.click(screen.getByText('b.txt').closest('[role="row"]')!, { ctrlKey: true })
    fireEvent.click(screen.getByRole('button', { name: '复制直链' }))
    expect(mocks.copyLines).toHaveBeenCalledWith([
      'http://localhost:3000/sd/VBmIstNM/a.txt?pwd=abc12',
      'http://localhost:3000/sd/VBmIstNM/b.txt?pwd=abc12',
    ])
  })

  it('打包下载 hands the package dialog a source that lists inside the share', async () => {
    sessionStorage.setItem('olw.share', JSON.stringify({ VBmIstNM: 'abc12' }))
    mocks.fsGet.mockResolvedValue(ok(G(F('影视', true))))
    mocks.fsList.mockResolvedValue(listResp([F('sub', true), F('a.txt')]))
    mount()
    fireEvent.click((await screen.findByText('sub')).closest('[role="row"]')!)
    fireEvent.click(screen.getByRole('button', { name: '打包下载' }))
    await waitFor(() => expect(mocks.packageDownload).toHaveBeenCalledTimes(1))
    const arg = mocks.packageDownload.mock.calls[0]![0] as { dir: string; objs: Obj[]; source: PackageSource }
    expect(arg.dir).toBe('/')
    expect(arg.objs.map((o) => o.name)).toEqual(['sub'])
    const ac = new AbortController()
    await arg.source.list('/sub', ac.signal)
    expect(mocks.fsList).toHaveBeenLastCalledWith(
      { path: '/@s/VBmIstNM/sub', password: 'abc12', perPage: 0 },
      ac.signal,
      { anonymous: true },
    )
    expect(arg.source.link({ path: '/sub/a.txt', zipName: 'sub/a.txt', size: 1, modified: '', sign: '' })).toBe(
      'http://localhost:3000/sd/VBmIstNM/sub/a.txt?pwd=abc12',
    )
  })

  it('asks for the 提取码 in share wording', async () => {
    mocks.fsGet.mockResolvedValue({ code: 403, message: 'wrong share code', data: null })
    mount()
    await screen.findByText('这个分享需要提取码')
    expect(screen.getByLabelText('提取码')).toBeTruthy()
    expect(screen.getByRole('button', { name: '打开' })).toBeTruthy()
  })

  it('a gone share says so, with the backend’s words', async () => {
    mocks.fsGet.mockResolvedValue({ code: 500, message: 'the share has expired or is no longer valid', data: null })
    mount()
    await screen.findByText('分享不存在或已失效')
    expect(screen.getByText('the share has expired or is no longer valid')).toBeTruthy()
  })

  it('a single-file share shows the file with 下载 and 复制直链, built from shareUrl', async () => {
    sessionStorage.setItem('olw.share', JSON.stringify({ StYXMbZS: 'a&b c' }))
    mocks.fsGet.mockResolvedValue(ok(G(F('config.json'), 'http://localhost:5299/sd/StYXMbZS/?pwd=a&b c')))
    mount('/@s/StYXMbZS')
    const dl = await screen.findByRole('button', { name: '下载' })
    expect(document.querySelector('.shp-card-name')?.textContent).toBe('config.json')
    fireEvent.click(dl)
    expect(mocks.saveLink).toHaveBeenCalledWith('http://localhost:3000/sd/StYXMbZS/?pwd=a%26b%20c', 'config.json')
    fireEvent.click(screen.getByRole('button', { name: '复制直链' }))
    expect(mocks.copyLines).toHaveBeenCalledWith(['http://localhost:3000/sd/StYXMbZS/?pwd=a%26b%20c'])
  })

  it('?pwd= in the address is tried first and persisted to sessionStorage', async () => {
    mocks.fsGet.mockImplementation(async (_p: string, pwd: string) =>
      pwd === 'abc12' ? ok(G(F('影视', true))) : { code: 403, message: 'wrong share code', data: null },
    )
    mocks.fsList.mockResolvedValue(listResp([F('a.txt')]))
    mount('/@s/VBmIstNM?pwd=abc12')
    await screen.findByText('a.txt')
    expect(screen.queryByText('这个分享需要提取码')).toBeNull()
    expect(JSON.parse(sessionStorage.getItem('olw.share') ?? '{}')).toEqual({ VBmIstNM: 'abc12' })
  })

  it('provides a language switcher in ShareTopBar for anonymous visitors', async () => {
    mocks.fsGet.mockResolvedValue(ok(G(F('影视', true))))
    mocks.fsList.mockResolvedValue(listResp([F('a.txt')]))
    mount()
    await screen.findByText('a.txt')
    fireEvent.click(screen.getByRole('button', { name: '切换语言' }))
    await waitFor(() => expect(locale()).toBe('en'))
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy()
  })

  it('supports page-level Ctrl+A, header/grid select-all, and yields Ctrl+A inside README text', async () => {
    mocks.fsGet.mockResolvedValue(ok(G(F('影视', true))))
    mocks.fsList.mockResolvedValue(listResp([F('a.txt'), F('b.txt')]))
    const { container } = mount()
    await screen.findByText('a.txt')

    // Page-level Ctrl+A works without clicking the grid first
    ;(document.activeElement as HTMLElement | null)?.blur()
    const ev = new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true })
    window.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(container.querySelectorAll('.ft-row.sel')).toHaveLength(2)

    // Master header checkbox toggles off
    const master = screen.getByRole('checkbox', { name: '取消全选' }) as HTMLInputElement
    expect(master.checked).toBe(true)
    fireEvent.click(master)
    expect(container.querySelectorAll('.ft-row.sel')).toHaveLength(0)

    // Ctrl+A while text/caret is in share README yields to browser (both list and window handlers)
    await waitFor(() => expect(container.querySelector('.rm-body')).toBeTruthy())
    const rm = container.querySelector('.rm-body')!
    const grid = container.querySelector<HTMLElement>('.ft')!
    grid.focus()
    const r = document.createRange()
    r.selectNodeContents(rm)
    r.collapse(true)
    getSelection()!.removeAllRanges()
    getSelection()!.addRange(r)
    expect(fireEvent.keyDown(grid, { key: 'a', ctrlKey: true })).toBe(true)
    expect(container.querySelectorAll('.ft-row.sel')).toHaveLength(0)
    getSelection()!.removeAllRanges()

    // Grid view shows .fg-bar select-all control
    setPref('view', 'grid')
    const gridMaster = await screen.findByRole('checkbox', { name: '全选' })
    fireEvent.click(gridMaster)
    expect(container.querySelectorAll('.fg-tile.sel')).toHaveLength(2)
    expect(container.querySelector('.fg-bar-cnt')?.textContent).toBe('2 / 2')
  })
})

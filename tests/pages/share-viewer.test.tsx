import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData, FsListData, Obj } from '~/api/types'

const mocks = vi.hoisted(() => ({
  fsGet: vi.fn(),
  fsList: vi.fn(),
  saveLink: vi.fn(),
  copyLines: vi.fn(),
  bools: { package_download: true, share_preview: true, share_preview_download_by_default: false } as Record<string, boolean>,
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

import SharePage from '~/pages/share/SharePage'
import { initRouter, loc, route } from '~/state/router'
import { closeMenu } from '~/ui/Menu'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const F = (name: string, is_dir = false, type = 4): Obj => ({
  name,
  size: 11,
  is_dir,
  modified: '2026-12-01T00:00:00Z',
  created: '2026-12-01T00:00:00Z',
  sign: '',
  thumb: '',
  type: is_dir ? 1 : type,
})
const G = (o: Obj, raw_url = ''): FsGetData => ({ ...o, raw_url, readme: '', header: '', provider: 'unknown', related: null })
const listResp = (objs: Obj[]) => ok<FsListData>({ content: objs, total: objs.length, readme: '', header: '', write: false, provider: 'unknown' })

function mount(url = '/@s/VBmIstNM') {
  history.replaceState(null, '', url)
  initRouter('/')
  return render(() => <SharePage sid={route().params.sid ?? ''} path={route().params.path ?? '/'} />)
}

let fetchMock: ReturnType<typeof vi.fn>

beforeAll(async () => {
  await import('~/pages/share/SharePage')
  await import('~/pages/viewer/Viewer')
  await import('~/pages/viewer/TextView')
})

beforeEach(() => {
  sessionStorage.clear()
  sessionStorage.setItem('olw.share', JSON.stringify({ VBmIstNM: 'abc12', StYXMbZS: 'abc12' }))
  mocks.bools = { package_download: true, share_preview: true, share_preview_download_by_default: false }
  mocks.strings = { site_title: 'MyNAS' }
  mocks.fsGet.mockReset()
  mocks.fsList.mockReset()
  mocks.saveLink.mockReset()
  mocks.copyLines.mockReset()
  fetchMock = vi.fn(async () => new Response('hello share', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
})

afterEach(() => {
  cleanup()
  closeMenu()
  sessionStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('SharePage viewer (share_preview)', () => {
  it('share_preview on, download_by_default off: double-click previews without token and Esc returns with selection', async () => {
    mocks.fsGet.mockImplementation(async (p: string) =>
      p === '/@s/VBmIstNM' ? ok(G(F('文档', true))) : ok(G(F('a.txt'))),
    )
    mocks.fsList.mockResolvedValue(listResp([F('a.txt'), F('b.txt')]))
    mount()

    const row = (await screen.findByText('a.txt')).closest('[role="row"]')!
    fireEvent.dblClick(row)

    await screen.findByDisplayValue('hello share')
    expect(loc().path).toBe('/@s/VBmIstNM/a.txt')
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3000/sd/VBmIstNM/a.txt?pwd=abc12',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
    const init = fetchMock.mock.calls[0]![1] as RequestInit | undefined
    expect(init?.headers ?? {}).not.toHaveProperty('Authorization')
    expect(screen.queryByRole('button', { name: '编辑' })).toBeNull()

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(loc().path).toBe('/@s/VBmIstNM'))
    expect(screen.getByText('a.txt').closest('[role="row"]')!.getAttribute('aria-selected')).toBe('true')
  })

  it('download_by_default on (the backend default): double-click downloads; 预览 opens the viewer', async () => {
    mocks.bools.share_preview_download_by_default = true
    mocks.fsGet.mockImplementation(async (p: string) =>
      p === '/@s/VBmIstNM' ? ok(G(F('文档', true))) : ok(G(F('a.txt'))),
    )
    mocks.fsList.mockResolvedValue(listResp([F('a.txt')]))
    mount()

    const row = (await screen.findByText('a.txt')).closest('[role="row"]')!
    fireEvent.dblClick(row)
    expect(mocks.saveLink).toHaveBeenCalledWith('http://localhost:3000/sd/VBmIstNM/a.txt?pwd=abc12', 'a.txt')
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.contextMenu(row)
    expect(screen.getByRole('menuitem', { name: '预览' })).toBeTruthy()
    closeMenu()

    fireEvent.click(row)
    fireEvent.click(screen.getByRole('button', { name: '预览' }))
    await screen.findByDisplayValue('hello share')
  })

  it('share_preview off: no 预览 anywhere', async () => {
    mocks.bools.share_preview = false
    mocks.fsGet.mockResolvedValue(ok(G(F('文档', true))))
    mocks.fsList.mockResolvedValue(listResp([F('a.txt')]))
    mount()

    const row = (await screen.findByText('a.txt')).closest('[role="row"]')!
    expect(screen.queryByRole('button', { name: '预览' })).toBeNull()
    fireEvent.contextMenu(row)
    expect(screen.queryByRole('menuitem', { name: '预览' })).toBeNull()
    closeMenu()
  })

  it('a deep link to a file inside the share opens its folder with the viewer', async () => {
    mocks.fsGet.mockImplementation(async (p: string) =>
      p === '/@s/VBmIstNM' ? ok(G(F('文档', true))) : ok(G(F('a.txt'))),
    )
    mocks.fsList.mockResolvedValue(listResp([F('a.txt'), F('b.txt')]))
    mount('/@s/VBmIstNM/a.txt')

    await screen.findByDisplayValue('hello share')
    expect(screen.getByText('b.txt')).toBeTruthy()

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(loc().path).toBe('/@s/VBmIstNM')
    expect(screen.getByText('a.txt').closest('[role="row"]')!.getAttribute('aria-selected')).toBe('true')
  })

  it('refreshing after closing a deep-linked file viewer refreshes the folder and keeps the viewer closed', async () => {
    mocks.fsGet.mockImplementation(async (p: string) =>
      p === '/@s/VBmIstNM' ? ok(G(F('文档', true))) : ok(G(F('a.txt'))),
    )
    mocks.fsList.mockResolvedValue(listResp([F('a.txt'), F('b.txt')]))
    mount('/@s/VBmIstNM/a.txt')

    await screen.findByDisplayValue('hello share')
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(loc().path).toBe('/@s/VBmIstNM')

    mocks.fsGet.mockClear()
    mocks.fsList.mockClear()
    fireEvent.click(screen.getByRole('button', { name: '刷新' }))
    await waitFor(() =>
      expect(mocks.fsList).toHaveBeenCalledWith(
        expect.objectContaining({ path: '/@s/VBmIstNM' }),
        expect.any(AbortSignal),
        { anonymous: true },
      ),
    )
    await Promise.resolve()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(mocks.fsGet).not.toHaveBeenCalled()
  })

  it('the single-file card offers 预览 when previews are on', async () => {
    mocks.fsGet.mockResolvedValue(ok(G(F('a.txt'))))
    mount('/@s/StYXMbZS')

    const btn = await screen.findByRole('button', { name: '预览' })
    fireEvent.click(btn)
    await screen.findByDisplayValue('hello share')
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3000/sd/StYXMbZS/?pwd=abc12',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
  })
})

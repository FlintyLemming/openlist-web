import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData, FsListData, Obj } from '~/api/types'

const mocks = vi.hoisted(() => ({
  fsGet: vi.fn(),
  fsList: vi.fn(),
  fsArchiveExtensions: vi.fn(),
  fsArchiveMeta: vi.fn(),
  fsArchiveList: vi.fn(),
  saveLink: vi.fn(),
  copyLines: vi.fn(),
  bools: {} as Record<string, boolean>,
  strings: { site_title: 'MyNAS' } as Record<string, string>,
}))

vi.mock('~/api/fs', async (orig) => ({
  ...(await orig<object>()),
  fsGet: (...a: unknown[]) => mocks.fsGet(...a),
  fsList: (...a: unknown[]) => mocks.fsList(...a),
}))
vi.mock('~/api/archive', async (orig) => ({
  ...(await orig<object>()),
  fsArchiveExtensions: (...a: unknown[]) => mocks.fsArchiveExtensions(...a),
  fsArchiveMeta: (...a: unknown[]) => mocks.fsArchiveMeta(...a),
  fsArchiveList: (...a: unknown[]) => mocks.fsArchiveList(...a),
}))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => null,
  token: () => 'stale',
  isGuest: () => false,
  permBit: () => true, // even if true, share mode must never expose decompress
  setting: (k: string) => mocks.strings[k] ?? '',
  settingBool: (k: string) => !!mocks.bools[k],
}))
vi.mock('~/pages/files/fileOps', async (orig) => ({
  ...(await orig<object>()),
  saveLink: (...a: unknown[]) => mocks.saveLink(...a),
  copyLines: (...a: unknown[]) => mocks.copyLines(...a),
}))

import { setLocale } from '~/i18n'
import SharePage from '~/pages/share/SharePage'
import { ensureArchiveDict } from '~/pages/viewer/archive/dict'
import { initRouter, route } from '~/state/router'
import { closeMenu } from '~/ui/Menu'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const F = (name: string, is_dir = false, type = 0): Obj => ({
  name,
  size: 256,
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
  await setLocale('zh-CN')
  await ensureArchiveDict('zh-CN')
  await import('~/pages/share/SharePage')
  await import('~/pages/viewer/Viewer')
  await import('~/pages/viewer/archive/ArchiveView')
  await import('~/pages/viewer/TextView')
  await import('~/pages/viewer/Unsupported')
})

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  sessionStorage.setItem('olw.share', JSON.stringify({ VBmIstNM: 'abc12', StYXMbZS: 'abc12' }))
  mocks.bools = {
    package_download: true,
    share_preview: true,
    share_preview_download_by_default: false,
    share_archive_preview: true,
    share_preview_archives_by_default: false,
  }
  mocks.fsArchiveExtensions.mockResolvedValue(['.zip', '.7z', '.rar'])
  mocks.fsArchiveMeta.mockResolvedValue(
    ok({
      comment: '',
      encrypted: false,
      raw_url: 'http://localhost:3000/sad/VBmIstNM/pack.zip?pwd=abc12',
      sign: '',
      content: [{ name: 'hello.txt', size: 12, is_dir: false, modified: '2026-12-01T00:00:00Z', type: 4 }],
    }),
  )
  fetchMock = vi.fn(async () => new Response('from shared zip', { status: 200 }))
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

describe('SharePage archive preview (/@s + /sad)', () => {
  it('shows Unsupported and skips archive/meta when share_archive_preview is false', async () => {
    mocks.bools.share_archive_preview = false
    mocks.fsGet.mockImplementation(async (p: string) =>
      p === '/@s/VBmIstNM' ? ok(G(F('共享', true))) : ok(G(F('pack.zip'))),
    )
    mocks.fsList.mockResolvedValue(listResp([F('pack.zip')]))
    mount()

    fireEvent.dblClick((await screen.findByText('pack.zip')).closest('[role="row"]')!)
    expect(await screen.findByText('无法预览此文件')).toBeTruthy()
    expect(mocks.fsArchiveMeta).not.toHaveBeenCalled()
  })

  it('respects share_preview_archives_by_default=false, previews inner files via /sad anonymously, and never shows Extract', async () => {
    mocks.fsGet.mockImplementation(async (p: string) =>
      p === '/@s/VBmIstNM' ? ok(G(F('共享', true))) : ok(G(F('pack.zip'))),
    )
    mocks.fsList.mockResolvedValue(listResp([F('pack.zip')]))
    mount()

    fireEvent.dblClick((await screen.findByText('pack.zip')).closest('[role="row"]')!)
    const startBtn = await screen.findByRole('button', { name: '预览压缩包内容' })
    expect(mocks.fsArchiveMeta).not.toHaveBeenCalled()

    fireEvent.click(startBtn)
    expect(await screen.findByText('hello.txt')).toBeTruthy()
    expect(mocks.fsArchiveMeta).toHaveBeenCalledWith(
      '/@s/VBmIstNM/pack.zip',
      'abc12',
      '',
      false,
      expect.objectContaining({ anonymous: true }),
    )
    // Never show Extract on anonymous share pages (fixes OpenList-Frontend Bug #4)
    expect(document.querySelector('button[aria-label="解压到…"]')).toBeNull()

    // Inner file preview fetches via /sad with pwd preserved and no Authorization header
    fireEvent.dblClick(screen.getByText('hello.txt'))
    expect(await screen.findByDisplayValue('from shared zip')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3000/sad/VBmIstNM/pack.zip?pwd=abc12&inner=%2Fhello.txt',
      expect.objectContaining({ cache: 'no-cache', signal: expect.any(AbortSignal) }),
    )
    const init = fetchMock.mock.calls[0]![1] as RequestInit | undefined
    expect(init?.headers ?? {}).not.toHaveProperty('Authorization')
  })

  it('supports single-file archive share (/@s/{sid}) with share_preview_archives_by_default=true', async () => {
    mocks.bools.share_preview_archives_by_default = true
    mocks.fsGet.mockResolvedValue(ok(G(F('single.zip'))))
    mocks.fsArchiveMeta.mockResolvedValue(
      ok({
        comment: '',
        encrypted: false,
        raw_url: 'http://localhost:3000/sad/StYXMbZS?pwd=abc12',
        sign: '',
        content: [{ name: 'only.txt', size: 8, is_dir: false, type: 4 }],
      }),
    )
    mount('/@s/StYXMbZS')

    fireEvent.click(await screen.findByRole('button', { name: '预览' }))
    expect(await screen.findByText('only.txt')).toBeTruthy()
    await waitFor(() =>
      expect(mocks.fsArchiveMeta).toHaveBeenCalledWith(
        '/@s/StYXMbZS',
        'abc12',
        '',
        false,
        expect.objectContaining({ anonymous: true }),
      ),
    )
    const row = screen.getByText('only.txt').closest('.vw-arc-row') as HTMLElement
    fireEvent.click(row.querySelector('button[aria-label="下载"]') as HTMLButtonElement)
    expect(mocks.saveLink).toHaveBeenCalledWith(
      'http://localhost:3000/sad/StYXMbZS?pwd=abc12&inner=%2Fonly.txt',
      'only.txt',
    )
  })
})

import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchiveMetaData } from '~/api/archive'
import type { FsGetData, Obj } from '~/api/types'
import { Perm } from '~/state/session'

const mocks = vi.hoisted(() => ({
  fsGet: vi.fn(),
  fsList: vi.fn(),
  fsDecompress: vi.fn(),
  fsVideoPreview: vi.fn(),
  fsArchiveExtensions: vi.fn(),
  fsArchiveMeta: vi.fn(),
  fsArchiveList: vi.fn(),
  saveLink: vi.fn(),
  copyLines: vi.fn(),
  decompressDialog: vi.fn(),
  refreshDirs: vi.fn(),
  noteTasks: vi.fn(),
  afterTasks: vi.fn(),
  afterTasksUnder: vi.fn(),
  settings: {} as Record<string, string>,
  userPerm: 0,
  userRole: 2,
}))

vi.mock('~/api/fs', async (orig) => ({
  ...(await orig<object>()),
  fsGet: (...a: unknown[]) => mocks.fsGet(...a),
  fsList: (...a: unknown[]) => mocks.fsList(...a),
  fsDecompress: (...a: unknown[]) => mocks.fsDecompress(...a),
  fsVideoPreview: (...a: unknown[]) => mocks.fsVideoPreview(...a),
}))
vi.mock('~/api/archive', async (orig) => ({
  ...(await orig<object>()),
  fsArchiveExtensions: (...a: unknown[]) => mocks.fsArchiveExtensions(...a),
  fsArchiveMeta: (...a: unknown[]) => mocks.fsArchiveMeta(...a),
  fsArchiveList: (...a: unknown[]) => mocks.fsArchiveList(...a),
}))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => ({ id: 1, username: 'admin', base_path: '/', role: mocks.userRole, permission: mocks.userPerm, disabled: false }),
  token: () => 'tok',
  setting: (k: string) => mocks.settings[k] ?? '',
  settingBool: (k: string) => mocks.settings[k] === 'true' || mocks.settings[k] === '1',
  permBit: (p: number) => ((mocks.userPerm >> p) & 1) === 1,
  can: (p: number) => mocks.userRole === 2 || ((mocks.userPerm >> p) & 1) === 1,
  account: () => '1\nadmin\n/',
}))
vi.mock('~/pages/files/fileOps', async (orig) => ({
  ...(await orig<object>()),
  saveLink: (...a: unknown[]) => mocks.saveLink(...a),
  copyLines: (...a: unknown[]) => mocks.copyLines(...a),
}))
vi.mock('~/pages/files/dialogs/DecompressDialog', () => ({
  decompressDialog: (...a: unknown[]) => mocks.decompressDialog(...a),
}))
vi.mock('~/pages/files/ops', async (orig) => ({
  ...(await orig<object>()),
  refreshDirs: (...a: unknown[]) => mocks.refreshDirs(...a),
  noteTasks: (...a: unknown[]) => mocks.noteTasks(...a),
  afterTasks: (...a: unknown[]) => mocks.afterTasks(...a),
  afterTasksUnder: (...a: unknown[]) => mocks.afterTasksUnder(...a),
}))

import { ArchivePasswordError } from '~/api/archive'
import { setLocale } from '~/i18n'
import { ensureArchiveDict } from '~/pages/viewer/archive/dict'
import { BIG_ARCHIVE_PDF } from '~/pages/viewer/PdfView'
import { Viewer } from '~/pages/viewer/Viewer'
import { dir } from '~/state/files'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const archiveObj = (name: string, provider = 'Local'): FsGetData => ({
  name,
  size: 1024,
  is_dir: false,
  modified: '2026-12-01T00:00:00Z',
  created: '2026-12-01T00:00:00Z',
  sign: 'obj-sign',
  thumb: '',
  type: 0,
  raw_url: `http://localhost:3000/d/dir/${name}?sign=obj-sign`,
  readme: '',
  header: '',
  provider,
  related: null,
})

const sampleMeta = (overrides: Partial<ArchiveMetaData> = {}): ArchiveMetaData => ({
  comment: 'Release notes here',
  encrypted: false,
  raw_url: 'http://localhost:3000/ae/dir/bundle.zip',
  sign: 'arch-sign',
  content: [
    {
      name: 'docs',
      size: 0,
      is_dir: true,
      modified: '2026-12-01T00:00:00Z',
      children: [
        { name: 'note.txt', size: 11, is_dir: false, modified: '2026-12-01T00:00:00Z', type: 4 },
        { name: 'nested.zip', size: 512, is_dir: false, modified: '2026-12-01T00:00:00Z', type: 0 },
      ],
    },
    { name: 'clip.mp4', size: 2048, is_dir: false, modified: '2026-12-01T00:00:00Z', type: 2 },
    { name: 'huge.pdf', size: BIG_ARCHIVE_PDF + 1024, is_dir: false, modified: '2026-12-01T00:00:00Z', type: 0 },
  ],
  ...overrides,
})

let fetchMock: ReturnType<typeof vi.fn>

beforeAll(async () => {
  await setLocale('zh-CN')
  await ensureArchiveDict('zh-CN')
  await import('~/pages/viewer/archive/ArchiveView')
  await import('~/pages/viewer/ImageView')
  await import('~/pages/viewer/TextView')
  await import('~/pages/viewer/PdfView')
  await import('~/pages/viewer/VideoView')
  await import('~/pages/viewer/Unsupported')
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.settings = { preview_archives_by_default: 'true' }
  mocks.userRole = 2
  mocks.userPerm = (1 << Perm.ReadArchives) | (1 << Perm.Decompress)
  mocks.fsArchiveExtensions.mockResolvedValue(['.zip', '.7z', '.rar', '.iso', '.tar.gz'])
  mocks.fsArchiveMeta.mockResolvedValue(ok(sampleMeta()))
  mocks.fsArchiveList.mockResolvedValue(ok({ content: [], total: 0 }))
  mocks.fsDecompress.mockResolvedValue(ok(null))
  mocks.noteTasks.mockReturnValue([])
  mocks.refreshDirs.mockResolvedValue(undefined)
  fetchMock = vi.fn(async () => new Response('inner text content', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
})

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('ArchiveView permissions & default preview setting', () => {
  it('checks raw permBit(Perm.ReadArchives) even for admins (admin without bit 12 gets Unsupported)', async () => {
    mocks.userRole = 2
    mocks.userPerm = 0
    render(() => <Viewer path="/dir/bundle.zip" initial={archiveObj('bundle.zip')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    expect(await screen.findByText('无法预览此文件')).toBeTruthy()
    expect(mocks.fsArchiveMeta).not.toHaveBeenCalled()
  })

  it('respects preview_archives_by_default=false and only loads meta when user clicks Preview archive', async () => {
    mocks.settings.preview_archives_by_default = 'false'
    render(() => <Viewer path="/dir/bundle.zip" initial={archiveObj('bundle.zip')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    const btn = await screen.findByRole('button', { name: '预览压缩包内容' })
    expect(mocks.fsArchiveMeta).not.toHaveBeenCalled()

    fireEvent.click(btn)
    expect(await screen.findByText('docs')).toBeTruthy()
    expect(mocks.fsArchiveMeta).toHaveBeenCalledTimes(1)
  })
})

describe('ArchiveView browsing, lazy list, password flows, and selective extract', () => {
  it('browses tree, filters, toggles comment, refreshes, and navigates with keyboard', async () => {
    render(() => <Viewer path="/dir/bundle.zip" initial={archiveObj('bundle.zip')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    expect(await screen.findByText('docs')).toBeTruthy()
    expect(mocks.fsArchiveMeta).toHaveBeenCalledTimes(1) // no double-fetch on mount

    // Collapsible comment
    fireEvent.click(screen.getByRole('button', { name: '压缩包注释' }))
    expect(screen.getByText('Release notes here')).toBeTruthy()

    // Filter
    fireEvent.input(screen.getByLabelText('筛选当前目录…'), { target: { value: 'clip' } })
    expect(screen.getByText('clip.mp4')).toBeTruthy()
    expect(screen.queryByText('docs')).toBeNull()
    fireEvent.input(screen.getByLabelText('筛选当前目录…'), { target: { value: '' } })

    // Enter subfolder via double-click and return via Backspace
    fireEvent.dblClick(screen.getByText('docs'))
    expect(await screen.findByText('note.txt')).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Backspace' })
    expect(await screen.findByText('clip.mp4')).toBeTruthy()

    // Refresh calls meta with refresh: true
    fireEvent.click(screen.getByRole('button', { name: '刷新' }))
    await waitFor(() =>
      expect(mocks.fsArchiveMeta).toHaveBeenLastCalledWith(
        '/dir/bundle.zip',
        '',
        '',
        true,
        expect.objectContaining({ signal: expect.any(AbortSignal), anonymous: false }),
      ),
    )
  })

  it('calls lazy fsArchiveList for ISO (content: null) and .tar.gz unloaded subfolders (children: null)', async () => {
    const isoFile: Obj = { name: 'sub', size: 0, is_dir: true, modified: '', created: '', sign: '', thumb: '', type: 1 }
    mocks.fsArchiveMeta.mockResolvedValueOnce(ok(sampleMeta({ content: null })))
    mocks.fsArchiveList
      .mockResolvedValueOnce(ok({ content: [isoFile], total: 1 }))
      .mockResolvedValueOnce(ok({ content: [{ ...isoFile, name: 'inside.txt', is_dir: false, type: 4, size: 9 }], total: 1 }))

    render(() => <Viewer path="/dir/disk.iso" initial={archiveObj('disk.iso')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    expect(await screen.findByText('sub')).toBeTruthy()
    expect(mocks.fsArchiveList).toHaveBeenNthCalledWith(1, '/dir/disk.iso', '', '', '/', false, expect.any(Object))

    fireEvent.dblClick(screen.getByText('sub'))
    expect(await screen.findByText('inside.txt')).toBeTruthy()
    expect(mocks.fsArchiveList).toHaveBeenNthCalledWith(2, '/dir/disk.iso', '', '', '/sub', false, expect.any(Object))
  })

  it('verifies encrypted ZIP password via fsArchiveList("/") before unlocking (fixes OpenList-Frontend Bug #5)', async () => {
    mocks.fsArchiveMeta.mockResolvedValue(ok(sampleMeta({ encrypted: true })))
    mocks.fsArchiveList
      .mockRejectedValueOnce(new ArchivePasswordError('wrong password'))
      .mockResolvedValueOnce(ok({ content: [], total: 0 }))

    render(() => <Viewer path="/dir/secret.zip" initial={archiveObj('secret.zip')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    const input = (await screen.findByLabelText('压缩包密码')) as HTMLInputElement
    fireEvent.input(input, { target: { value: 'wrong' } })
    fireEvent.click(screen.getByRole('button', { name: '解锁' }))

    expect(await screen.findByText('密码错误，请重试')).toBeTruthy()
    expect(mocks.fsArchiveList).toHaveBeenCalledWith('/dir/secret.zip', '', 'wrong', '/', false, expect.any(Object))

    fireEvent.input(screen.getByLabelText('压缩包密码'), { target: { value: 'right' } })
    fireEvent.click(screen.getByRole('button', { name: '解锁' }))
    expect(await screen.findByText('docs')).toBeTruthy()
  })

  it('supports manual password button for content-only encrypted 7z/RAR (encrypted: false on meta)', async () => {
    render(() => <Viewer path="/dir/content.7z" initial={archiveObj('content.7z')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    expect(await screen.findByText('docs')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '设置或修改压缩包密码' }))
    const input = await screen.findByLabelText('压缩包密码')
    expect(screen.getByRole('button', { name: '取消' })).toBeTruthy()
    fireEvent.input(input, { target: { value: 'rarpass' } })
    fireEvent.click(screen.getByRole('button', { name: '解锁' }))
    await waitFor(() =>
      expect(mocks.fsArchiveMeta).toHaveBeenLastCalledWith('/dir/content.7z', '', 'rarpass', false, expect.any(Object)),
    )
  })

  it('inline Download uses archiveInnerUrl with meta.sign, and inline Extract uses selective inner_path + cacheFull: false', async () => {
    mocks.decompressDialog.mockResolvedValue({ dst: '/extracted', pass: '', newDir: false, overwrite: true })
    render(() => <Viewer path="/dir/bundle.zip" initial={archiveObj('bundle.zip')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    fireEvent.dblClick(await screen.findByText('docs'))
    const row = (await screen.findByText('note.txt')).closest('.vw-arc-row') as HTMLElement

    // Inline download
    const dl = row.querySelector('button[aria-label="下载"]') as HTMLButtonElement
    fireEvent.click(dl)
    expect(mocks.saveLink).toHaveBeenCalledWith(
      'http://localhost:3000/ae/dir/bundle.zip?inner=%2Fdocs%2Fnote.txt&sign=arch-sign',
      'note.txt',
    )

    // Inline selective extract
    const ex = row.querySelector('button[aria-label="解压到…"]') as HTMLButtonElement
    fireEvent.click(ex)
    await waitFor(() =>
      expect(mocks.fsDecompress).toHaveBeenCalledWith({
        srcDir: '/dir',
        dstDir: '/extracted',
        names: ['bundle.zip'],
        archivePass: '',
        innerPath: '/docs/note.txt',
        cacheFull: false,
        putIntoNewDir: false,
        overwrite: true,
      }),
    )

    // Without Perm.Decompress, inline Extract buttons are hidden
    cleanup()
    mocks.userPerm = 1 << Perm.ReadArchives
    render(() => <Viewer path="/dir/bundle.zip" initial={archiveObj('bundle.zip')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    expect(await screen.findByText('docs')).toBeTruthy()
    expect(document.querySelector('button[aria-label="解压到…"]')).toBeNull()
  })
})

describe('Inner-file nested Viewer reuse & safety guards', () => {
  it('rewrites /ad -> /ap for inner text bytes, hides Open in new tab, and restores focus on close', async () => {
    mocks.fsArchiveMeta.mockResolvedValue(ok(sampleMeta({ raw_url: 'http://localhost:3000/ad/dir/bundle.zip' })))
    render(() => <Viewer path="/dir/bundle.zip" initial={archiveObj('bundle.zip')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    fireEvent.dblClick(await screen.findByText('docs'))
    fireEvent.dblClick(await screen.findByText('note.txt'))

    const area = (await screen.findByDisplayValue('inner text content')) as HTMLTextAreaElement
    expect(area.readOnly).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3000/ap/dir/bundle.zip?inner=%2Fdocs%2Fnote.txt&sign=arch-sign',
      expect.objectContaining({ cache: 'no-cache', signal: expect.any(AbortSignal) }),
    )

    // Open in new tab is hidden inside inner Viewer and empty More button is omitted on desktop
    const dialogs = screen.getAllByRole('dialog')
    const innerDialog = dialogs[dialogs.length - 1]!
    expect(innerDialog.querySelector('button[aria-label="更多"]')).toBeNull()

    // Esc closes inner Viewer and restores focus to ArchiveView's list
    fireEvent.keyDown(innerDialog, { key: 'Escape' })
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1))
    await waitFor(() => expect(document.activeElement?.classList.contains('vw-arc-list')).toBe(true))
  })

  it('guards encrypted inner files (hides Copy Link, disables iframe_previews & external players) and blocks nested archives', async () => {
    mocks.settings.iframe_previews = '{"zip":{"Ext":"https://v/?u=$e_url"},"mp4":{"Ext":"https://v/?u=$e_url"}}'
    mocks.fsArchiveMeta.mockResolvedValue(ok(sampleMeta({ encrypted: true })))
    mocks.fsArchiveList.mockResolvedValue(ok({ content: [], total: 0 }))

    render(() => <Viewer path="/dir/secret.zip" initial={archiveObj('secret.zip', 'AliyundriveOpen')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    fireEvent.input(await screen.findByLabelText('压缩包密码'), { target: { value: 'topsecret' } })
    fireEvent.click(screen.getByRole('button', { name: '解锁' }))

    // Inner video: shows no-seek hint, hides external players & Copy Link, never invokes AliyunVideoView
    fireEvent.dblClick(await screen.findByText('clip.mp4'))
    expect(await screen.findByText('压缩包内媒体流不支持拖动进度')).toBeTruthy()
    expect(mocks.fsVideoPreview).not.toHaveBeenCalled()
    const innerDlg = screen.getAllByRole('dialog')[1]!
    expect(innerDlg.querySelector('button[aria-label="复制直链"]')).toBeNull()
    expect(innerDlg.querySelector('button[aria-label="用其他播放器打开"]')).toBeNull()
    expect(innerDlg.querySelector('iframe')).toBeNull()
    fireEvent.keyDown(innerDlg, { key: 'Escape' })
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1))

    // Nested archive (.zip inside .zip): renders Unsupported, never calls fsArchiveMeta again
    const callsBefore = mocks.fsArchiveMeta.mock.calls.length
    fireEvent.dblClick(screen.getByText('docs'))
    fireEvent.dblClick(await screen.findByText('nested.zip'))
    expect(await screen.findByText('无法预览此文件')).toBeTruthy()
    expect(mocks.fsArchiveMeta.mock.calls.length).toBe(callsBefore)
  })

  it('asks confirmation before buffering a large inner PDF (> 24 MiB)', async () => {
    render(() => <Viewer path="/dir/bundle.zip" initial={archiveObj('bundle.zip')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    fireEvent.dblClick(await screen.findByText('huge.pdf'))
    expect(await screen.findByRole('button', { name: '仍要打开' })).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('handles header-encrypted 7z/RAR (code 202 on meta) and aborts inflight fetch on unmount', async () => {
    let seenSignal: AbortSignal | undefined
    mocks.fsArchiveMeta.mockImplementationOnce((_p: string, _d: string, _a: string, _r: boolean, o?: { signal?: AbortSignal }) => {
      seenSignal = o?.signal
      return new Promise(() => {})
    })
    const { unmount } = render(() => <Viewer path="/dir/pending.7z" initial={archiveObj('pending.7z')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    await waitFor(() => expect(seenSignal).toBeDefined())
    expect(seenSignal!.aborted).toBe(false)
    unmount()
    expect(seenSignal!.aborted).toBe(true)

    mocks.fsArchiveMeta
      .mockRejectedValueOnce(new ArchivePasswordError('need pass'))
      .mockRejectedValueOnce(new ArchivePasswordError('wrong pass'))
      .mockResolvedValueOnce(ok(sampleMeta({ encrypted: false })))
    render(() => <Viewer path="/dir/locked.7z" initial={archiveObj('locked.7z')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    fireEvent.input(await screen.findByLabelText('压缩包密码'), { target: { value: 'bad' } })
    fireEvent.click(screen.getByRole('button', { name: '解锁' }))
    expect(await screen.findByText('密码错误，请重试')).toBeTruthy()
    fireEvent.input(screen.getByLabelText('压缩包密码'), { target: { value: 'good' } })
    fireEvent.click(screen.getByRole('button', { name: '解锁' }))
    expect(await screen.findByText('docs')).toBeTruthy()
  })

  it('steps between sibling inner files with → and displays non-seekable hint in inner AudioView', async () => {
    mocks.fsArchiveMeta.mockResolvedValue(
      ok(
        sampleMeta({
          content: [
            { name: 'a.txt', size: 5, is_dir: false, type: 4 },
            { name: 'song.mp3', size: 1024, is_dir: false, type: 3 },
          ],
        }),
      ),
    )
    render(() => <Viewer path="/dir/bundle.zip" initial={archiveObj('bundle.zip')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    fireEvent.dblClick(await screen.findByText('a.txt'))
    await screen.findByDisplayValue('inner text content')

    const innerDlg = screen.getAllByRole('dialog')[1]!
    fireEvent.keyDown(innerDlg, { key: 'ArrowRight' })
    expect(await screen.findByText('压缩包内媒体流不支持拖动进度')).toBeTruthy()
    expect(document.querySelector('audio')?.getAttribute('src')).toBe(
      'http://localhost:3000/ae/dir/bundle.zip?inner=%2Fsong.mp3&sign=arch-sign',
    )
  })

  it('does not hijack Enter on focused buttons or modified keys in ArchiveView, while Enter on the list opens cursored item', async () => {
    render(() => <Viewer path="/dir/bundle.zip" initial={archiveObj('bundle.zip')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    expect(await screen.findByText('docs')).toBeTruthy()
    const dlg = screen.getByRole('dialog')
    const list = document.querySelector('.vw-arc-list') as HTMLElement

    // Move cursor onto the first item ('docs')
    fireEvent.keyDown(list, { key: 'ArrowDown' })
    expect(document.querySelector('.vw-arc-row.sel')?.textContent).toContain('docs')

    // Pressing Enter while focused on a button must NOT be intercepted or open 'docs'
    const refreshBtn = screen.getByRole('button', { name: '刷新' })
    refreshBtn.focus()
    const enterOnBtn = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    refreshBtn.dispatchEvent(enterOnBtn)
    expect(enterOnBtn.defaultPrevented).toBe(false)
    expect(screen.queryByText('note.txt')).toBeNull()

    // Modified keys (Ctrl+End, Meta+ArrowDown) are not intercepted
    const ctrlEnd = new KeyboardEvent('keydown', { key: 'End', ctrlKey: true, bubbles: true, cancelable: true })
    list.dispatchEvent(ctrlEnd)
    expect(ctrlEnd.defaultPrevented).toBe(false)
    expect(document.querySelector('.vw-arc-row.sel')?.textContent).toContain('docs')

    // Plain Enter on the list opens the cursored folder ('docs')
    fireEvent.keyDown(list, { key: 'Enter' })
    expect(await screen.findByText('note.txt')).toBeTruthy()

    // Alt+Backspace is not intercepted inside a subfolder
    const altBack = new KeyboardEvent('keydown', { key: 'Backspace', altKey: true, bubbles: true, cancelable: true })
    dlg.dispatchEvent(altBack)
    expect(altBack.defaultPrevented).toBe(false)
    expect(screen.getByText('note.txt')).toBeTruthy()
  })

  it('keeps the user in their current subfolder when refreshing inside an ISO or lazy .tar.gz subdir', async () => {
    // 1. ISO (meta.content === null)
    const subDir: Obj = { name: 'sub', size: 0, is_dir: true, modified: '', created: '', sign: '', thumb: '', type: 1 }
    const innerFile: Obj = { name: 'iso.txt', size: 8, is_dir: false, modified: '', created: '', sign: '', thumb: '', type: 4 }
    mocks.fsArchiveMeta.mockResolvedValue(ok(sampleMeta({ content: null })))
    mocks.fsArchiveList
      .mockResolvedValueOnce(ok({ content: [subDir], total: 1 }))
      .mockResolvedValueOnce(ok({ content: [innerFile], total: 1 }))
      .mockResolvedValueOnce(ok({ content: [{ ...innerFile, name: 'iso-refreshed.txt' }], total: 1 }))

    render(() => <Viewer path="/dir/disk.iso" initial={archiveObj('disk.iso')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    fireEvent.dblClick(await screen.findByText('sub'))
    expect(await screen.findByText('iso.txt')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '刷新' }))
    expect(await screen.findByText('iso-refreshed.txt')).toBeTruthy()
    expect(mocks.fsArchiveList).toHaveBeenLastCalledWith('/dir/disk.iso', '', '', '/sub', true, expect.any(Object))

    // 2. Lazy .tar.gz subfolder (children: null)
    cleanup()
    mocks.fsArchiveMeta.mockResolvedValue(
      ok(sampleMeta({ content: [{ name: 'lazy', size: 0, is_dir: true, children: null }] })),
    )
    mocks.fsArchiveList
      .mockResolvedValueOnce(ok({ content: [{ ...innerFile, name: 'tar.txt' }], total: 1 }))
      .mockResolvedValueOnce(ok({ content: [{ ...innerFile, name: 'tar-refreshed.txt' }], total: 1 }))

    render(() => <Viewer path="/dir/pkg.tar.gz" initial={archiveObj('pkg.tar.gz')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    fireEvent.dblClick(await screen.findByText('lazy'))
    expect(await screen.findByText('tar.txt')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '刷新' }))
    expect(await screen.findByText('tar-refreshed.txt')).toBeTruthy()
    expect(mocks.fsArchiveList).toHaveBeenLastCalledWith('/dir/pkg.tar.gz', '', '', '/lazy', true, expect.any(Object))
  })

  it('namespaces resumeStore keys for native /ad inner videos without leaking query params', async () => {
    localStorage.clear()
    mocks.fsArchiveMeta.mockResolvedValue(
      ok(
        sampleMeta({
          raw_url: 'http://localhost:3000/ad/dir/movie-box.zip',
          sign: 'secret-sign',
          content: [{ name: 'clip.mp4', size: 2048, is_dir: false, modified: '', type: 2 }],
        }),
      ),
    )
    render(() => <Viewer path="/dir/movie-box.zip" initial={archiveObj('movie-box.zip')} writable onSwitch={vi.fn()} onClose={vi.fn()} />)
    fireEvent.dblClick(await screen.findByText('clip.mp4'))
    const video = await waitFor(() => {
      const v = document.querySelector('video')
      if (!v) throw new Error('no video')
      return v
    })
    Object.defineProperty(video, 'duration', { value: 120, configurable: true })
    Object.defineProperty(video, 'currentTime', { value: 30, writable: true, configurable: true })
    fireEvent.loadedMetadata(video)
    fireEvent.pause(video)

    const saved = localStorage.getItem('olw.resume') ?? ''
    expect(saved).toContain('archive:/ad/dir/movie-box.zip#/clip.mp4')
    expect(saved).not.toContain('secret-sign')
    expect(saved).not.toContain('pass=')
    localStorage.clear()
  })

  it('isolates nested Viewer keyboard navigation, subview keys, Escape, and marks it with .vw-nested', async () => {
    const outerFiles: Obj[] = [
      { name: 'alpha.txt', size: 10, is_dir: false, modified: '', created: '', sign: 's1', thumb: '', type: 4 },
      { name: 'UI-Design-Kit-2026.zip', size: 135782, is_dir: false, modified: '', created: '', sign: 's2', thumb: '', type: 0 },
      { name: 'zz-storage-sync.json', size: 2048, is_dir: false, modified: '', created: '', sign: 's3', thumb: '', type: 4 },
    ]
    mocks.fsList.mockResolvedValue(
      ok({ content: outerFiles, total: outerFiles.length, readme: '', header: '', write: true, provider: 'Local' }),
    )
    await dir.open('/dir', { refresh: true })
    try {
      mocks.fsArchiveMeta.mockResolvedValue(
        ok(
          sampleMeta({
            raw_url: 'http://localhost:3000/ae/dir/UI-Design-Kit-2026.zip',
            content: [
              { name: 'hero.jpg', size: 66457, is_dir: false, modified: '2026-12-01T00:00:00Z', type: 5 },
              { name: 'thumb.png', size: 12000, is_dir: false, modified: '2026-12-01T00:00:00Z', type: 5 },
            ],
          }),
        ),
      )

      const outerOnSwitch = vi.fn()
      const outerOnClose = vi.fn()
      render(() => (
        <Viewer
          path="/dir/UI-Design-Kit-2026.zip"
          initial={archiveObj('UI-Design-Kit-2026.zip')}
          writable
          onSwitch={outerOnSwitch}
          onClose={outerOnClose}
        />
      ))
      expect(await screen.findByText('hero.jpg')).toBeTruthy()
      expect(screen.getByText('2 / 3')).toBeTruthy()

      // Open inner image in nested Viewer
      fireEvent.dblClick(screen.getByText('hero.jpg'))
      await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(2))
      const [outerDlg, innerDlg] = screen.getAllByRole('dialog') as [HTMLElement, HTMLElement]
      expect(outerDlg.classList.contains('vw-nested')).toBe(false)
      expect(innerDlg.classList.contains('vw-nested')).toBe(true)

      const innerImg = () => innerDlg.querySelector('img') as HTMLImageElement | null
      await waitFor(() => expect(innerImg()?.getAttribute('alt')).toBe('hero.jpg'))

      // Subview onKey (R rotates inner image once loaded) works on topmost nested Viewer
      Object.defineProperty(innerImg()!, 'naturalWidth', { value: 400, configurable: true })
      Object.defineProperty(innerImg()!, 'naturalHeight', { value: 300, configurable: true })
      fireEvent.load(innerImg()!)
      fireEvent.keyDown(innerDlg, { key: 'r' })
      await waitFor(() => expect(innerImg()!.style.transform).toContain('rotate(90deg)'))

      // ArrowLeft at start of inner images must NOT navigate outer Viewer to alpha.txt
      fireEvent.keyDown(innerDlg, { key: 'ArrowLeft' })
      await Promise.resolve()
      expect(outerOnSwitch).not.toHaveBeenCalled()
      expect(innerImg()?.getAttribute('alt')).toBe('hero.jpg')

      // ArrowRight navigates ONLY inner images (hero.jpg -> thumb.png), never outer Viewer (storage-sync.json)
      fireEvent.keyDown(innerDlg, { key: 'ArrowRight' })
      await waitFor(() => expect(innerImg()?.getAttribute('alt')).toBe('thumb.png'))
      expect(outerOnSwitch).not.toHaveBeenCalled()

      // ArrowRight at end of inner images must NOT navigate outer Viewer
      fireEvent.keyDown(innerDlg, { key: 'ArrowRight' })
      await Promise.resolve()
      expect(outerOnSwitch).not.toHaveBeenCalled()
      expect(innerImg()?.getAttribute('alt')).toBe('thumb.png')

      // ArrowLeft navigates ONLY inner images back to hero.jpg
      fireEvent.keyDown(innerDlg, { key: 'ArrowLeft' })
      await waitFor(() => expect(innerImg()?.getAttribute('alt')).toBe('hero.jpg'))
      expect(outerOnSwitch).not.toHaveBeenCalled()

      // Even events dispatched directly on outerDlg while nested Viewer is open are ignored
      fireEvent.keyDown(outerDlg, { key: 'ArrowRight' })
      fireEvent.keyDown(outerDlg, { key: 'Escape' })
      await Promise.resolve()
      expect(outerOnSwitch).not.toHaveBeenCalled()
      expect(outerOnClose).not.toHaveBeenCalled()
      expect(screen.getAllByRole('dialog')).toHaveLength(2)

      // Escape closes ONLY inner Viewer and keeps outer ArchiveView open
      fireEvent.keyDown(innerDlg, { key: 'Escape' })
      await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1))
      expect(outerOnClose).not.toHaveBeenCalled()
      expect(screen.getByText('hero.jpg')).toBeTruthy()
      expect(screen.getByText('thumb.png')).toBeTruthy()

      // Once inner Viewer is closed, outer Viewer handles Escape again
      fireEvent.keyDown(outerDlg, { key: 'Escape' })
      await waitFor(() => expect(outerOnClose).toHaveBeenCalledWith(true))
    } finally {
      mocks.fsList.mockResolvedValue(ok({ content: [], total: 0, readme: '', header: '', write: true, provider: 'Local' }))
      await dir.open('/dir', { refresh: true })
    }
  })
})

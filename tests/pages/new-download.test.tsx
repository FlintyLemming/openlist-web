import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '~/api/types'

const mocks = vi.hoisted(() => ({
  offlineTools: vi.fn(),
  addOfflineDownload: vi.fn(),
  pickFolder: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  refreshUndone: vi.fn(),
  me: { id: 1, username: 'u', base_path: '/', role: 0, permission: 1 << 2, disabled: false } as User | null,
  account: '1\nu\n/',
  admin: false,
}))

vi.mock('~/api/offline', async (orig) => ({
  ...(await orig<object>()),
  offlineTools: (...a: unknown[]) => mocks.offlineTools(...a),
  addOfflineDownload: (...a: unknown[]) => mocks.addOfflineDownload(...a),
}))
vi.mock('~/ui/FolderPicker', () => ({
  pickFolder: (...a: unknown[]) => mocks.pickFolder(...a),
}))
vi.mock('~/ui/Toast', () => ({
  toast: {
    success: (...a: unknown[]) => mocks.toastSuccess(...a),
    error: (...a: unknown[]) => mocks.toastError(...a),
  },
}))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  me: () => mocks.me,
  account: () => mocks.account,
  isAdmin: () => mocks.admin,
  permBit: (p: number) => !!mocks.me && (((mocks.me.permission >> p) & 1) === 1),
}))
vi.mock('~/state/tasks', async (orig) => {
  const m = await orig<typeof import('~/state/tasks')>()
  return {
    ...m,
    tasks: {
      ...m.tasks,
      refreshUndone: (...a: unknown[]) => mocks.refreshUndone(...a),
    },
  }
})

import { readLastDir } from '~/pages/transfer/lastDir'
import { newDownloadDialog } from '~/pages/transfer/NewDownloadDialog'
import { TaskToolbar } from '~/pages/transfer/TaskToolbar'
import { prefs, setPref } from '~/state/prefs'
import { initRouter, loc } from '~/state/router'
import { render } from '@solidjs/testing-library'

const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })
const B = (s: string) => new TextEncoder().encode(s)
const T1 = B('d8:announce31:http://tracker.example/announce4:infod6:lengthi12345e4:name9:hello.txt12:piece lengthi16384e6:pieces20:' + 'a'.repeat(20) + 'ee')
const T1_MAGNET = 'magnet:?xt=urn:btih:8fba429427846487c7303dee262f887f23e749ec&dn=hello.txt&xl=12345&tr=http%3A%2F%2Ftracker.example%2Fannounce'

const linksBox = () => document.querySelector<HTMLTextAreaElement>('textarea.dlg-links')!
const okButton = () => screen.getByRole('button', { name: '确定' }) as HTMLButtonElement
const cancelOpen = async () => {
  const btn = document.querySelector<HTMLButtonElement>('.dlg-foot .btn:not(.primary)')
  if (btn) fireEvent.click(btn)
  await Promise.resolve()
  await Promise.resolve()
}

beforeAll(async () => {
  await import('~/pages/transfer/NewDownloadDialog')
})

beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/@transfer')
  initRouter('/')
  setPref('offlineTool', '')
  setPref('offlinePolicy', 'delete_on_upload_succeed')
  mocks.me = { id: 1, username: 'u', base_path: '/', role: 0, permission: 1 << 2, disabled: false }
  mocks.account = '1\nu\n/'
  mocks.admin = false
  mocks.offlineTools.mockReset().mockResolvedValue(ok(['SimpleHttp', 'aria2']))
  mocks.addOfflineDownload.mockReset().mockResolvedValue(ok({ tasks: [] }))
  mocks.pickFolder.mockReset().mockResolvedValue(null)
  mocks.toastSuccess.mockReset()
  mocks.toastError.mockReset()
  mocks.refreshUndone.mockReset().mockResolvedValue(undefined)
})

afterEach(async () => {
  await cancelOpen()
  cleanup()
  document.querySelectorAll('.scrim').forEach((el) => el.remove())
  localStorage.clear()
})

describe('NewDownloadDialog', () => {
  it('focuses the links box on open', async () => {
    const p = newDownloadDialog({ dir: '/本地存储/下载' })
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy())
    expect(document.activeElement).toBe(linksBox())
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(await p).toBe(0)
  })

  it('asks for the tools of the absolute target folder, again when it changes', async () => {
    const p1 = newDownloadDialog({ dir: '/本地存储/下载' })
    await waitFor(() => expect(mocks.offlineTools).toHaveBeenCalledWith('/本地存储/下载', expect.any(AbortSignal)))
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    await p1
    await Promise.resolve()

    mocks.offlineTools.mockClear()
    mocks.me = { id: 1, username: 'u', base_path: '/home/u', role: 0, permission: 1 << 2, disabled: false }
    mocks.account = '1\nu\n/home/u'
    const p2 = newDownloadDialog({ dir: '/本地存储/下载' })
    await waitFor(() => expect(mocks.offlineTools).toHaveBeenCalledWith('/home/u/本地存储/下载', expect.any(AbortSignal)))

    mocks.pickFolder.mockResolvedValueOnce('/影视')
    fireEvent.click(screen.getByRole('button', { name: '浏览…' }))
    await waitFor(() => expect(mocks.offlineTools).toHaveBeenCalledWith('/home/u/影视', expect.any(AbortSignal)))

    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    await p2
  })

  it('counts the links as they are typed', async () => {
    const p = newDownloadDialog({ dir: '/本地存储/下载' })
    await waitFor(() => expect(linksBox()).toBeTruthy())
    fireEvent.input(linksBox(), { target: { value: 'magnet:?xt=urn:btih:a&dn=x\n\nhttps://h/a.iso\n' } })
    await waitFor(() => expect(document.querySelector('.dlg-body')!.textContent).toContain('识别到 2 个：磁力 1 · HTTP 1'))
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    await p
  })

  it('stops SimpleHttp links it cannot take, before sending', async () => {
    const p = newDownloadDialog({ dir: '/本地存储/下载' })
    await waitFor(() => expect(screen.getByRole('radio', { name: 'HTTP' })).toBeTruthy())
    fireEvent.click(screen.getByRole('radio', { name: 'HTTP' }))
    fireEvent.input(linksBox(), { target: { value: 'magnet:?xt=urn:btih:a' } })
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('HTTP 下载器只支持 http(s) 链接；磁力等其他链接请换一个下载器')
    expect(okButton().disabled).toBe(true)

    fireEvent.click(screen.getByRole('radio', { name: 'aria2' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(okButton().disabled).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    await p
  })

  it('offers 边下边传 only with SimpleHttp, and drops it when the tool changes', async () => {
    const p = newDownloadDialog({ dir: '/本地存储/下载' })
    await waitFor(() => expect(screen.getByRole('radio', { name: 'HTTP' })).toBeTruthy())
    fireEvent.click(screen.getByRole('radio', { name: 'HTTP' }))
    const sel = screen.getByRole('combobox', { name: '临时文件' }) as HTMLSelectElement
    expect([...sel.options].map((o) => o.value)).toContain('upload_download_stream')
    fireEvent.change(sel, { target: { value: 'upload_download_stream' } })
    expect(sel.value).toBe('upload_download_stream')

    fireEvent.click(screen.getByRole('radio', { name: 'aria2' }))
    await waitFor(() => expect([...sel.options].map((o) => o.value)).not.toContain('upload_download_stream'))
    expect(sel.value).toBe('delete_on_upload_succeed')

    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    await p
  })

  it('ed2k: stopped without a tool that takes it, hinted and let through with one', async () => {
    const p1 = newDownloadDialog({ dir: '/本地存储/下载' })
    await waitFor(() => expect(screen.getByRole('radio', { name: 'HTTP' })).toBeTruthy())
    fireEvent.input(linksBox(), { target: { value: 'ed2k://|file|a.iso|1|ABCD|/' } })
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('ed2k 链接需要迅雷、迅雷 X、迅雷浏览器或 115 工具，目前没有可用的')
    expect(okButton().disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    await p1
    await Promise.resolve()

    mocks.offlineTools.mockResolvedValueOnce(ok(['SimpleHttp', 'Thunder']))
    const p2 = newDownloadDialog({ dir: '/本地存储/下载' })
    await waitFor(() => expect(screen.getByRole('radio', { name: 'HTTP' })).toBeTruthy())
    fireEvent.click(screen.getByRole('radio', { name: 'HTTP' }))
    fireEvent.input(linksBox(), { target: { value: 'ed2k://|file|a.iso|1|ABCD|/' } })
    await waitFor(() =>
      expect(document.querySelector('.dlg-body')!.textContent).toContain(
        'ed2k 链接需要迅雷、迅雷 X、迅雷浏览器或 115 工具；所选下载器不支持时，后端会自动改用其中可用的一个。',
      ),
    )
    expect(screen.queryByRole('alert')).toBeNull()
    expect(okButton().disabled).toBe(false)

    fireEvent.click(okButton())
    expect(await p2).toBe(1)
    expect(mocks.addOfflineDownload).toHaveBeenCalledWith({
      path: '/本地存储/下载',
      urls: ['ed2k://|file|a.iso|1|ABCD|/'],
      tool: 'SimpleHttp',
      policy: 'delete_on_upload_succeed',
    })
  })

  it('sends one link per request, in order, then closes and offers 查看', async () => {
    const p = newDownloadDialog({ dir: '/本地存储/下载' })
    await waitFor(() => expect(screen.getByRole('radio', { name: 'aria2' })).toBeTruthy())
    fireEvent.click(screen.getByRole('radio', { name: 'aria2' }))
    const l1 = 'https://h/a.iso'
    const l2 = 'magnet:?xt=urn:btih:abc'
    fireEvent.input(linksBox(), { target: { value: `${l1}\n${l2}` } })
    fireEvent.click(okButton())

    expect(await p).toBe(2)
    expect(mocks.addOfflineDownload.mock.calls).toEqual([
      [{ path: '/本地存储/下载', urls: [l1], tool: 'aria2', policy: 'delete_on_upload_succeed' }],
      [{ path: '/本地存储/下载', urls: [l2], tool: 'aria2', policy: 'delete_on_upload_succeed' }],
    ])
    expect(mocks.toastSuccess).toHaveBeenCalledWith('已添加 2 个下载', expect.objectContaining({ label: '查看' }))
    const action = mocks.toastSuccess.mock.calls[0]![1] as { label: string; onClick: () => void }
    action.onClick()
    expect(loc().path).toBe('/@transfer/offline')
    expect(prefs.offlineTool).toBe('aria2')
    expect(readLastDir()).toBe('/本地存储/下载')
    expect(mocks.refreshUndone).toHaveBeenCalledWith(['offline_download', 'offline_download_transfer'])
  })

  it('stops at the first refused link, keeps the rest in the box and says what went in', async () => {
    mocks.addOfflineDownload
      .mockResolvedValueOnce(ok({ tasks: [] }))
      .mockResolvedValueOnce({ code: 500, message: 'boom', data: null })
    const p = newDownloadDialog({ dir: '/本地存储/下载' })
    await waitFor(() => expect(screen.getByRole('radio', { name: 'HTTP' })).toBeTruthy())
    fireEvent.input(linksBox(), { target: { value: 'https://h/1\nhttps://h/2\nhttps://h/3' } })
    fireEvent.click(okButton())

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('已添加 1 个；第 2 个失败：boom')
    expect(linksBox().value).toBe('https://h/2\nhttps://h/3')
    expect(mocks.addOfflineDownload).toHaveBeenCalledTimes(2)
    expect(mocks.refreshUndone).toHaveBeenCalledWith(['offline_download', 'offline_download_transfer'])

    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(await p).toBe(0)
  })

  it('no tool at all', async () => {
    mocks.offlineTools.mockResolvedValueOnce(ok([]))
    const p1 = newDownloadDialog({ dir: '/本地存储/下载' })
    await waitFor(() => expect(document.querySelector('.dlg-body')!.textContent).toContain('没有可用的下载器'))
    expect(okButton().disabled).toBe(true)
    expect(screen.queryByRole('button', { name: '去设置下载器' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    await p1
    await Promise.resolve()

    mocks.admin = true
    mocks.offlineTools.mockResolvedValueOnce(ok([]))
    const p2 = newDownloadDialog({ dir: '/本地存储/下载' })
    const go = await screen.findByRole('button', { name: '去设置下载器' })
    fireEvent.click(go)
    expect(await p2).toBe(0)
    expect(loc().path).toBe('/@transfer/downloaders')
  })

  it('a dropped .torrent becomes a magnet line, and the drop goes no further', async () => {
    const winDrop = vi.fn()
    window.addEventListener('drop', winDrop)
    try {
      const p = newDownloadDialog({ dir: '/本地存储/下载' })
      await waitFor(() => expect(linksBox()).toBeTruthy())
      const file = new File([T1], 'a.torrent', { type: 'application/x-bittorrent' })
      const body = document.querySelector<HTMLElement>('.dlg-body')!
      const target = body.firstElementChild ?? body
      fireEvent.drop(target, { dataTransfer: { files: [file], types: ['Files'] } })
      await waitFor(() => expect(linksBox().value).toContain(T1_MAGNET))
      expect(winDrop).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: '取消' }))
      await p
    } finally {
      window.removeEventListener('drop', winDrop)
    }
  })

  it('Ctrl+Enter in the links box submits, Enter adds a line', async () => {
    const p = newDownloadDialog({ dir: '/本地存储/下载' })
    await waitFor(() => expect(screen.getByRole('radio', { name: 'HTTP' })).toBeTruthy())
    fireEvent.input(linksBox(), { target: { value: 'https://h/a.iso' } })
    fireEvent.keyDown(linksBox(), { key: 'Enter' })
    await Promise.resolve()
    expect(mocks.addOfflineDownload).not.toHaveBeenCalled()

    fireEvent.keyDown(linksBox(), { key: 'Enter', ctrlKey: true })
    expect(await p).toBe(1)
    expect(mocks.addOfflineDownload).toHaveBeenCalledTimes(1)
  })
})

describe('TaskToolbar new download button', () => {
  const counts = { all: 0, running: 0, failed: 0, finished: 0 }
  const bar = () => (
    <TaskToolbar
      filter="all"
      counts={counts}
      canRetry={false}
      canCancel={false}
      canDelete={false}
      onRetry={() => {}}
      onCancel={() => {}}
      onDelete={() => {}}
      onClear={() => {}}
      onFilter={() => {}}
      onRefresh={() => {}}
    />
  )

  it('shows 新增下载 only when permBit(OfflineDownload) is set, and opens the dialog on click', async () => {
    mocks.me = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 0, disabled: false }
    mocks.admin = true
    render(bar)
    expect(screen.queryByRole('button', { name: '新增下载' })).toBeNull()
    cleanup()

    mocks.me = { id: 1, username: 'admin', base_path: '/', role: 2, permission: 1 << 2, disabled: false }
    render(bar)
    const btn = screen.getByRole('button', { name: '新增下载' })
    expect(btn.classList.contains('primary')).toBe(true)
    fireEvent.click(btn)
    const dlg = await screen.findByRole('dialog')
    fireEvent.click(dlg.querySelector<HTMLButtonElement>('.dlg-foot .btn:not(.primary)')!)
  })
})

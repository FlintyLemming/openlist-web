import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData } from '~/api/types'

const api = vi.hoisted(() => ({ fsPutText: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
const refresh = vi.hoisted(() => vi.fn())
vi.mock('~/pages/files/ops', async (orig) => ({ ...(await orig<object>()), refreshDirs: refresh }))
const confirm = vi.hoisted(() => vi.fn())
vi.mock('~/ui/Dialog', async (orig) => ({ ...(await orig<object>()), confirmDialog: confirm }))
vi.mock('~/state/session', async (orig) => ({ ...(await orig<object>()), me: () => ({ base_path: '/u' }), token: () => 'tok' }))

import { fetchBytes, type ViewCtx } from '~/pages/viewer/context'
import { PDF_WAIT_MS, PdfView } from '~/pages/viewer/PdfView'
import { TextView } from '~/pages/viewer/TextView'
import { setStoredPassword } from '~/state/files'

const bytes = (a: number[] | string) => (typeof a === 'string' ? new TextEncoder().encode(a) : new Uint8Array(a)).buffer
const data = (name: string, size = 5): FsGetData => ({
  name, size, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: 4, raw_url: `http://h/d/${name}`, readme: '', header: '', provider: 'Local', related: null,
})

/** A view context as the viewer builds it, recording what the view registers. */
function ctxOf(o: { path: string; data: FsGetData; read: () => Promise<ArrayBuffer>; writable?: boolean; edit?: boolean }) {
  const tools = document.createElement('div')
  document.body.append(tools)
  const seen = { key: null as ((e: KeyboardEvent, typing: boolean) => boolean) | null, guard: null as (() => boolean | Promise<boolean>) | null }
  const ctx: ViewCtx = {
    path: o.path, folder: o.path.slice(0, o.path.lastIndexOf('/')) || '/', data: o.data, writable: () => o.writable ?? true, edit: !!o.edit, tools,
    bytes: vi.fn(o.read), download: vi.fn(), copyLink: vi.fn(), iframes: [], showIframe: vi.fn(),
    setGuard: (fn) => (seen.guard = fn), onKey: (fn) => (seen.key = fn),
  }
  return { ctx, seen, tools }
}
const press = (k: string, o: KeyboardEventInit = {}) => new KeyboardEvent('keydown', { key: k, cancelable: true, ...o })

beforeEach(() => {
  vi.clearAllMocks()
  api.fsPutText.mockResolvedValue({ code: 200, message: 'success', data: null })
})
afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('fetchBytes', () => {
  it('reads the file through /p with its sign and the token, revalidating the cache', async () => {
    const f = vi.fn(async () => ({ ok: true, arrayBuffer: async () => bytes('x') }))
    vi.stubGlobal('fetch', f)
    await fetchBytes('/a/b c.txt', 'sg', new AbortController().signal)
    expect(f).toHaveBeenCalledWith(
      `${location.origin}/p/u/a/b%20c.txt?sign=sg`,
      expect.objectContaining({ headers: { Authorization: 'tok' }, cache: 'no-cache' }),
    )
  })

  it('fails on an HTTP error instead of handing back an error page', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 403, arrayBuffer: async () => bytes('denied') })))
    await expect(fetchBytes('/a/b.txt', '', new AbortController().signal)).rejects.toThrow('403')
  })
})

describe('TextView', () => {
  it('saves with Ctrl+S, overwriting, with the folder password', async () => {
    setStoredPassword('/lock', 'pw')
    const { ctx, seen } = ctxOf({ path: '/lock/a.txt', data: data('a.txt'), read: async () => bytes('hello') })
    render(() => <TextView ctx={ctx} />)
    const area = (await screen.findByRole('textbox')) as HTMLTextAreaElement
    expect(area.value).toBe('hello')
    fireEvent.input(area, { target: { value: 'hello!' } })
    expect(seen.key!(press('s', { ctrlKey: true }), true)).toBe(true)
    await waitFor(() => expect(api.fsPutText).toHaveBeenCalledWith('/lock/a.txt', 'hello!', { overwrite: true, password: 'pw' }))
    await waitFor(() => expect(refresh).toHaveBeenCalledWith(['/lock']))
    expect(await seen.guard!()).toBe(true) // saved: nothing to ask about
    setStoredPassword('/lock', '')
  })

  it('saves with ⌘S on a non-Latin keyboard layout too', async () => {
    const { ctx, seen } = ctxOf({ path: '/a/a.txt', data: data('a.txt'), read: async () => bytes('hi') })
    render(() => <TextView ctx={ctx} />)
    fireEvent.input(await screen.findByRole('textbox'), { target: { value: 'hi!' } })
    expect(seen.key!(press('ы', { code: 'KeyS', metaKey: true }), true)).toBe(true)
    await waitFor(() => expect(api.fsPutText).toHaveBeenCalledWith('/a/a.txt', 'hi!', { overwrite: true, password: '' }))
  })

  it('asks before leaving unsaved edits, and warns before the page unloads', async () => {
    const { ctx, seen } = ctxOf({ path: '/a/a.txt', data: data('a.txt'), read: async () => bytes('hi') })
    render(() => <TextView ctx={ctx} />)
    fireEvent.input(await screen.findByRole('textbox'), { target: { value: 'changed' } })
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
    confirm.mockResolvedValueOnce(false)
    expect(await seen.guard!()).toBe(false)
    confirm.mockResolvedValueOnce(true)
    expect(await seen.guard!()).toBe(true)
    expect(await seen.guard!()).toBe(true) // given up: not asked again
    const later = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(later)
    expect(later.defaultPrevented).toBe(false)
  })

  it('asks before reading a file over 2 MB', async () => {
    const { ctx } = ctxOf({ path: '/a/big.log', data: data('big.log', 3 * 1024 * 1024), read: async () => bytes('x') })
    render(() => <TextView ctx={ctx} />)
    expect(screen.getByText('文件较大（3 MB），仍要打开？')).toBeTruthy()
    expect(ctx.bytes).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '仍要打开' }))
    expect(await screen.findByRole('textbox')).toBeTruthy()
    expect(ctx.bytes).toHaveBeenCalledTimes(1)
  })

  it('reads text that is not UTF-8 as GB18030 and re-reads it in the encoding picked', async () => {
    const { ctx } = ctxOf({ path: '/a/gbk.txt', data: data('gbk.txt'), read: async () => bytes([0xa4, 0xa4, 0xa4, 0xe5]) })
    render(() => <TextView ctx={ctx} />)
    const area = (await screen.findByRole('textbox')) as HTMLTextAreaElement
    const enc = screen.getByRole('combobox') as HTMLSelectElement
    await waitFor(() => expect(enc.value).toBe('gb18030'))
    expect([...enc.options].map((x) => x.text)).toEqual(['UTF-8', 'GB18030', 'Big5', 'Shift_JIS', 'UTF-16LE'])
    fireEvent.change(enc, { target: { value: 'big5' } })
    await waitFor(() => expect(area.value).toBe('中文'))
    expect(enc.value).toBe('big5')
  })

  it('shows a visible error when the text cannot be read', async () => {
    const { ctx } = ctxOf({ path: '/a/a.txt', data: data('a.txt'), read: async () => Promise.reject(new Error('403')) })
    render(() => <TextView ctx={ctx} />)
    expect(await screen.findByText('无法读取文件内容')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '下载' }))
    expect(ctx.download).toHaveBeenCalled()
  })
})

describe('PdfView', () => {
  it('shows the bytes as a PDF and gives the object URL back when it closes', async () => {
    const create = vi.fn((_: Blob) => 'blob:pdf')
    const revoke = vi.fn()
    const had = { create: URL.createObjectURL, revoke: URL.revokeObjectURL } // jsdom has neither
    URL.createObjectURL = create
    URL.revokeObjectURL = revoke
    try {
      const { ctx } = ctxOf({ path: '/a/b.pdf', data: data('b.pdf'), read: async () => bytes('%PDF') })
      const { unmount } = render(() => <PdfView ctx={ctx} />)
      await waitFor(() => expect(document.querySelector('iframe')?.getAttribute('src')).toBe('blob:pdf'))
      expect(create.mock.calls[0]![0].type).toBe('application/pdf')
      unmount()
      expect(revoke).toHaveBeenCalledWith('blob:pdf')
    } finally {
      URL.createObjectURL = had.create
      URL.revokeObjectURL = had.revoke
    }
  })

  it('makes no object URL for bytes that arrive after it closed', async () => {
    const create = vi.fn((_: Blob) => 'blob:late')
    const had = URL.createObjectURL
    URL.createObjectURL = create
    try {
      let arrive!: (b: ArrayBuffer) => void
      const { ctx } = ctxOf({ path: '/a/b.pdf', data: data('b.pdf'), read: () => new Promise((r) => (arrive = r)) })
      const { unmount } = render(() => <PdfView ctx={ctx} />)
      unmount()
      arrive(bytes('%PDF'))
      await Promise.resolve()
      expect(create).not.toHaveBeenCalled()
    } finally {
      URL.createObjectURL = had
    }
  })

  it('falls back to the storage link, and offers a download when nothing shows within 8 seconds', async () => {
    vi.useFakeTimers()
    const { ctx } = ctxOf({ path: '/a/b.pdf', data: data('b.pdf'), read: async () => Promise.reject(new Error('proxy not allowed')) })
    render(() => <PdfView ctx={ctx} />)
    await vi.advanceTimersByTimeAsync(10)
    expect(document.querySelector('iframe')?.getAttribute('src')).toBe('http://h/d/b.pdf')
    await vi.advanceTimersByTimeAsync(PDF_WAIT_MS)
    expect(screen.getByText('该存储不支持在线预览 PDF')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '下载' }))
    expect(ctx.download).toHaveBeenCalled()
  })

  it('keeps the storage link once it has loaded', async () => {
    vi.useFakeTimers()
    const { ctx } = ctxOf({ path: '/a/b.pdf', data: data('b.pdf'), read: async () => Promise.reject(new Error('proxy not allowed')) })
    render(() => <PdfView ctx={ctx} />)
    await vi.advanceTimersByTimeAsync(10)
    fireEvent.load(document.querySelector('iframe')!)
    await vi.advanceTimersByTimeAsync(PDF_WAIT_MS)
    expect(screen.queryByText('该存储不支持在线预览 PDF')).toBeNull()
    expect(document.querySelector('iframe')).toBeTruthy()
  })
})

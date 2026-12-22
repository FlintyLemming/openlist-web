import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { createSignal } from 'solid-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FsGetData } from '~/api/types'

const api = vi.hoisted(() => ({ fsPutText: vi.fn() }))
vi.mock('~/api/fs', async (orig) => ({ ...(await orig<object>()), ...api }))
const refresh = vi.hoisted(() => vi.fn())
vi.mock('~/pages/files/ops', async (orig) => ({ ...(await orig<object>()), refreshDirs: refresh }))
const confirm = vi.hoisted(() => vi.fn())
vi.mock('~/ui/Dialog', async (orig) => ({ ...(await orig<object>()), confirmDialog: confirm }))
vi.mock('~/state/session', async (orig) => ({ ...(await orig<object>()), me: () => ({ base_path: '/u' }), token: () => 'tok' }))

import { fetchBytes, HttpError, type ViewCtx } from '~/pages/viewer/context'
import { HtmlView, pageUrl } from '~/pages/viewer/HtmlView'
import { ImageView } from '~/pages/viewer/ImageView'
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
    bytes: vi.fn(o.read), link: 'http://h/d/x', download: vi.fn(), copyLink: vi.fn(), iframes: [], showIframe: vi.fn(),
    listing: () => [], switchTo: vi.fn(), autoplay: false,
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
    const r = fetchBytes('/a/b.txt', '', new AbortController().signal)
    await expect(r).rejects.toThrow('403')
    await expect(r).rejects.toBeInstanceOf(HttpError)
    await expect(r).rejects.toMatchObject({ status: 403 })
  })
})

describe('ImageView', () => {
  it('fits an image without a natural size (an SVG with only a viewBox) to the window instead of showing it at 1×1', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
    const { ctx } = ctxOf({ path: '/a/v.svg', data: { ...data('v.svg'), type: 5 }, read: async () => bytes('') })
    render(() => <ImageView ctx={ctx} />)
    const img = document.querySelector('img')!
    Object.defineProperty(img, 'naturalWidth', { value: 0 })
    Object.defineProperty(img, 'naturalHeight', { value: 0 })
    fireEvent.load(img)
    expect([img.style.width, img.style.height]).toEqual(['800px', '600px'])
    vi.restoreAllMocks()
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
    const enc = screen.getByRole('combobox', { name: '编码' }) as HTMLSelectElement
    await waitFor(() => expect(enc.value).toBe('gb18030'))
    expect([...enc.options].map((x) => x.text)).toEqual(['UTF-8', 'GB18030', 'Big5', 'Shift_JIS', 'UTF-16LE'])
    fireEvent.change(enc, { target: { value: 'big5' } })
    await waitFor(() => expect(area.value).toBe('中文'))
    expect(enc.value).toBe('big5')
  })

  it('keeps unsaved edits when the session changes underneath (no new read)', async () => {
    const [session, setSession] = createSignal('a')
    // Building the request reads the session (token, base path), as fetchBytes does.
    const { ctx } = ctxOf({ path: '/a/a.txt', data: data('a.txt'), read: async () => (session(), bytes('hi')) })
    render(() => <TextView ctx={ctx} />)
    const area = (await screen.findByRole('textbox')) as HTMLTextAreaElement
    fireEvent.input(area, { target: { value: 'hi, edited' } })
    setSession('b')
    await new Promise((r) => setTimeout(r, 0))
    expect(ctx.bytes).toHaveBeenCalledTimes(1)
    expect(area.value).toBe('hi, edited')
  })

  it('shows a visible error when the text cannot be read', async () => {
    const { ctx } = ctxOf({ path: '/a/a.txt', data: data('a.txt'), read: async () => Promise.reject(new Error('403')) })
    render(() => <TextView ctx={ctx} />)
    expect(await screen.findByText('无法读取文件内容')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '下载' }))
    expect(ctx.download).toHaveBeenCalled()
  })
})

describe('HtmlView', () => {
  it('renders the page in a sandbox of its own origin, with the source a click away even when read-only', async () => {
    const { ctx, tools } = ctxOf({ path: '/a/p.html', data: data('p.html'), read: async () => bytes('<h1>hi</h1>'), writable: false })
    render(() => <HtmlView ctx={ctx} />)
    await waitFor(() => expect(document.querySelector('iframe')).toBeTruthy())
    const frame = document.querySelector('iframe')!
    expect(frame.getAttribute('src')).toBe(pageUrl('<h1>hi</h1>'))
    expect(frame.hasAttribute('srcdoc')).toBe(false) // it would tell the page our address, password and all
    const allowed = frame.getAttribute('sandbox')!.split(' ')
    expect(allowed).toContain('allow-scripts')
    expect(allowed).not.toContain('allow-same-origin') // together with scripts it would hand the page our token
    expect(allowed.some((a) => a.startsWith('allow-top-navigation'))).toBe(false)
    fireEvent.click(tools.querySelector('button[aria-label="源码"]')!)
    expect(document.querySelector('iframe')).toBeNull()
    const area = document.querySelector('textarea')!
    expect([area.value, area.readOnly]).toEqual(['<h1>hi</h1>', true])
    fireEvent.click(tools.querySelector('button[aria-label="预览"]')!)
    expect(document.querySelector('iframe')).toBeTruthy()
  })

  it('shows edits in the rendering', async () => {
    const { ctx, tools } = ctxOf({ path: '/a/p.html', data: data('p.html'), read: async () => bytes('<p>1</p>') })
    render(() => <HtmlView ctx={ctx} />)
    await waitFor(() => expect(document.querySelector('iframe')).toBeTruthy())
    fireEvent.click(tools.querySelector('button[aria-label="源码"]')!)
    fireEvent.input(document.querySelector('textarea')!, { target: { value: '<p>2</p>' } })
    fireEvent.click(tools.querySelector('button[aria-label="预览"]')!)
    expect(document.querySelector('iframe')!.getAttribute('src')).toBe(pageUrl('<p>2</p>'))
  })

  it('makes a UTF-8 address of any text', () => {
    expect(pageUrl('<a href="#x">中</a>\ud800')).toBe('data:text/html;charset=utf-8,%EF%BB%BF%3Ca%20href%3D%22%23x%22%3E%E4%B8%AD%3C%2Fa%3E%EF%BF%BD')
  })
})

describe('PdfView', () => {
  const noCors = () => vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))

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

  it('offers a retry, not the storage link, when /p fails for another reason than a refusal', async () => {
    const create = vi.fn((_: Blob) => 'blob:pdf')
    const had = URL.createObjectURL
    URL.createObjectURL = create
    try {
      let fail: Error | null = new HttpError(502)
      const { ctx } = ctxOf({ path: '/a/b.pdf', data: data('b.pdf'), read: async () => (fail ? Promise.reject(fail) : bytes('%PDF')) })
      render(() => <PdfView ctx={ctx} />)
      expect(await screen.findByText('无法读取文件内容')).toBeTruthy()
      expect(document.querySelector('iframe')).toBeNull() // the storage link would download the file on this backend
      fail = null
      fireEvent.click(screen.getByRole('button', { name: '重试' }))
      await waitFor(() => expect(document.querySelector('iframe')?.getAttribute('src')).toBe('blob:pdf'))
      cleanup()
      const dropped = ctxOf({ path: '/a/b.pdf', data: data('b.pdf'), read: async () => Promise.reject(new TypeError('Failed to fetch')) })
      render(() => <PdfView ctx={dropped.ctx} />)
      expect(await screen.findByText('无法读取文件内容')).toBeTruthy()
      expect(document.querySelector('iframe')).toBeNull()
    } finally {
      URL.createObjectURL = had
    }
  })

  it('reads the PDF from the storage itself when /p refuses, sending nothing of ours along', async () => {
    const create = vi.fn((_: Blob) => 'blob:direct')
    const had = URL.createObjectURL
    URL.createObjectURL = create
    try {
      const f = vi.fn(async (..._: unknown[]) => ({ ok: true, arrayBuffer: async () => bytes('%PDF') }))
      vi.stubGlobal('fetch', f)
      const { ctx } = ctxOf({ path: '/a/b.pdf', data: data('b.pdf'), read: async () => Promise.reject(new HttpError(403)) })
      render(() => <PdfView ctx={ctx} />)
      await waitFor(() => expect(document.querySelector('iframe')?.getAttribute('src')).toBe('blob:direct'))
      expect(f.mock.calls[0]![0]).toBe('http://h/d/b.pdf')
      expect(f.mock.calls[0]![1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
      expect(f.mock.calls[0]![1]).not.toHaveProperty('headers')
    } finally {
      URL.createObjectURL = had
    }
  })

  it('frames the storage link when /p refuses and the link cannot be read, and offers a download when nothing shows within 8 seconds', async () => {
    vi.useFakeTimers()
    noCors()
    const { ctx } = ctxOf({ path: '/a/b.pdf', data: data('b.pdf'), read: async () => Promise.reject(new HttpError(403)) })
    render(() => <PdfView ctx={ctx} />)
    await vi.advanceTimersByTimeAsync(10)
    expect(document.querySelector('iframe')?.getAttribute('src')).toBe('http://h/d/b.pdf')
    await vi.advanceTimersByTimeAsync(PDF_WAIT_MS)
    expect(screen.getByText('该存储不支持在线预览 PDF')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '下载' }))
    expect(ctx.download).toHaveBeenCalled()
  })

  it('frames only a web page from the storage: any other kind of link offers the download at once (F30)', async () => {
    vi.useFakeTimers()
    noCors()
    for (const raw of ['javascript:parent.alert(document.domain)', '\u0001javascript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,<b>x</b>']) {
      const { ctx } = ctxOf({ path: '/a/b.pdf', data: { ...data('b.pdf'), raw_url: raw }, read: async () => Promise.reject(new HttpError(403)) })
      const { unmount } = render(() => <PdfView ctx={ctx} />)
      await vi.advanceTimersByTimeAsync(10)
      expect(document.querySelector('iframe')).toBeNull()
      expect(screen.getByText('该存储不支持在线预览 PDF')).toBeTruthy()
      unmount()
    }
    const { ctx } = ctxOf({ path: '/a/b.pdf', data: { ...data('b.pdf'), raw_url: '/d/a/b.pdf?sign=sg' }, read: async () => Promise.reject(new HttpError(403)) })
    render(() => <PdfView ctx={ctx} />)
    await vi.advanceTimersByTimeAsync(10)
    expect(document.querySelector('iframe')?.getAttribute('src')).toBe('/d/a/b.pdf?sign=sg') // same site, relative: framed
  })

  it('keeps the storage link once it has loaded', async () => {
    vi.useFakeTimers()
    noCors()
    const { ctx } = ctxOf({ path: '/a/b.pdf', data: data('b.pdf'), read: async () => Promise.reject(new HttpError(403)) })
    render(() => <PdfView ctx={ctx} />)
    await vi.advanceTimersByTimeAsync(10)
    fireEvent.load(document.querySelector('iframe')!)
    await vi.advanceTimersByTimeAsync(PDF_WAIT_MS)
    expect(screen.queryByText('该存储不支持在线预览 PDF')).toBeNull()
    expect(document.querySelector('iframe')).toBeTruthy()
  })
})

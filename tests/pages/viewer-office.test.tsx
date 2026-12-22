import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { utils, write, type WorkBook } from 'xlsx'
import type { FsGetData } from '~/api/types'
import { HttpError, type ViewCtx } from '~/pages/viewer/context'
import { detachSvg, guardLinks } from '~/pages/viewer/office/frame'
import { BIG_OFFICE, OfficeView } from '~/pages/viewer/office/OfficeView'
import { readSheets } from '~/pages/viewer/office/sheet'
import { MAX_COLS, MAX_ROWS } from '~/pages/viewer/office/SheetTable'
import { checkUnpacked, TooBig } from '~/pages/viewer/office/zip'

const file = (wb: WorkBook, bookType: 'xlsx' | 'biff8' = 'xlsx') => write(wb, { type: 'array', bookType }) as ArrayBuffer
function book() {
  const wb = utils.book_new()
  const a = utils.aoa_to_sheet([['销售', null, null], ['一月', 1234.5, 0.25], ['<img src=x onerror=alert(1)>', true, null]])
  a['!merges'] = [utils.decode_range('A1:C1')]
  a['B2'].z = '#,##0.00'
  a['C2'].z = '0%'
  utils.book_append_sheet(wb, a, '数据')
  utils.book_append_sheet(wb, utils.aoa_to_sheet([]), '空表')
  utils.book_append_sheet(wb, utils.aoa_to_sheet([['x']]), '隐藏')
  wb.Workbook = { Sheets: [{ Hidden: 0 }, { Hidden: 0 }, { Hidden: 1 }] }
  return wb
}
const data = (name: string, size = 5): FsGetData => ({
  name, size, is_dir: false, modified: '', created: '', sign: 'sg', thumb: '', type: 0, raw_url: `http://h/d/${name}`, readme: '', header: '', provider: 'Local', related: null,
})
const ctxOf = (d: FsGetData, read: () => Promise<ArrayBuffer>): ViewCtx => ({
  path: `/a/${d.name}`, folder: '/a', data: d, writable: () => true, edit: false, tools: document.createElement('div'),
  bytes: vi.fn(read), link: 'http://h/d/x', download: vi.fn(), copyLink: vi.fn(), setGuard: vi.fn(), onKey: vi.fn(),
  iframes: [{ name: 'Microsoft', template: 'https://v/?src=$e_url' }], showIframe: vi.fn(), listing: () => [], switchTo: vi.fn(), autoplay: false,
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('readSheets', () => {
  it.each(['xlsx', 'biff8'] as const)('reads the visible sheets of a workbook as formatted text (%s)', (type) => {
    const [a, empty, ...rest] = readSheets(file(book(), type))
    expect(rest).toEqual([])
    expect([a!.name, a!.cols, a!.cut]).toEqual(['数据', ['A', 'B', 'C'], false])
    expect(a!.rows[0]).toEqual([{ text: '销售', num: false, rowSpan: 1, colSpan: 3 }, null, null])
    expect(a!.rows[1]!.map((c) => [c!.text, c!.num])).toEqual([['一月', false], ['1,234.50', true], ['25%', true]])
    expect(empty).toMatchObject({ name: '空表', rows: [] })
  })

  it('reads web pages and text saved as .xls, in UTF-8 or GBK, keeping long numbers as written', () => {
    // 销售 in GBK
    const gbk = new Uint8Array([...'<table><tr><td>'].map((c) => c.charCodeAt(0)).concat(0xcf, 0xfa, 0xca, 0xdb, [...'</td><td>110101199001011234</td></tr></table>'].map((c) => c.charCodeAt(0))))
    expect(readSheets(gbk.buffer)[0]!.rows[0]!.map((c) => c!.text)).toEqual(['销售', '110101199001011234'])
    const tsv = new TextEncoder().encode('姓名\t编号\n张三\t007\n').buffer
    expect(readSheets(tsv)[0]!.rows.map((r) => r.map((c) => c!.text))).toEqual([['姓名', '编号'], ['张三', '007']])
  })

  it('refuses a file that unpacks to far more than its size', () => {
    const b = file(book())
    expect(() => checkUnpacked(b)).not.toThrow()
    const v = new DataView(b)
    let at = 0
    while (v.getUint32(at, true) !== 0x02014b50) at++
    v.setUint32(at + 24, 0x7fffffff, true)
    expect(() => checkUnpacked(b)).toThrow(TooBig)
    expect(() => readSheets(b)).toThrow(TooBig)
    expect(() => checkUnpacked(new ArrayBuffer(3))).not.toThrow()
  })

  it('leaves out what is beyond the limits and says so', () => {
    const wb = utils.book_new()
    utils.book_append_sheet(wb, utils.aoa_to_sheet(Array.from({ length: MAX_ROWS + 5 }, (_, i) => [i])), 'rows')
    utils.book_append_sheet(wb, utils.aoa_to_sheet([Array.from({ length: MAX_COLS + 1 }, (_, i) => i)]), 'cols')
    utils.book_append_sheet(wb, utils.aoa_to_sheet(Array.from({ length: MAX_ROWS }, (_, i) => [i])), 'fits')
    const [rows, cols, fits] = readSheets(file(wb))
    expect([rows!.rows.length, rows!.cut]).toEqual([MAX_ROWS, true])
    expect([cols!.cols.length, cols!.cut]).toEqual([MAX_COLS, true])
    expect([fits!.rows.length, fits!.cut]).toEqual([MAX_ROWS, false])
  })
})

describe('OfficeView', () => {
  it('shows a workbook as tables, cells as plain text, one tab per sheet', async () => {
    const ctx = ctxOf(data('a.xlsx'), async () => file(book()))
    render(() => <OfficeView ctx={ctx} />)
    expect(await screen.findByText('1,234.50')).toBeTruthy()
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeTruthy()
    expect(document.querySelector('img')).toBeNull()
    expect(screen.getByText('销售').getAttribute('colspan')).toBe('3')
    fireEvent.click(screen.getByRole('button', { name: '空表' }))
    expect(screen.getByText('这个工作表没有内容')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '隐藏' })).toBeNull()
  })

  it('retries a read that failed', async () => {
    let fail = true
    const ctx = ctxOf(data('a.xlsx'), async () => (fail ? Promise.reject(new HttpError(502)) : file(book())))
    render(() => <OfficeView ctx={ctx} />)
    expect(await screen.findByText('无法读取文件内容')).toBeTruthy()
    fail = false
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByText('1,234.50')).toBeTruthy()
  })

  it('offers the online previewers when the storage lets nobody read the file', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    const ctx = ctxOf(data('a.xlsx'), async () => Promise.reject(new HttpError(403)))
    render(() => <OfficeView ctx={ctx} />)
    expect(await screen.findByText('该存储不允许网页读取文件内容')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '重试' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '用 Microsoft 预览' }))
    expect(ctx.showIframe).toHaveBeenCalledWith(0)
  })

  it('says so when the file cannot be parsed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(() => <OfficeView ctx={ctxOf(data('a.xlsx'), async () => new Uint8Array([0x50, 0x4b, 3, 4, 1, 2]).buffer)} />)
    expect(await screen.findByText('无法显示这个文档')).toBeTruthy()
  })

  it('asks before reading a large document', async () => {
    const ctx = ctxOf(data('a.xlsx', BIG_OFFICE + 1), async () => file(book()))
    render(() => <OfficeView ctx={ctx} />)
    expect(ctx.bytes).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '仍要打开' }))
    expect(await screen.findByText('1,234.50')).toBeTruthy()
  })

  it('draws Word and PowerPoint files into a frame that runs and loads nothing of its own', () => {
    for (const [n, scripts] of [['a.docx', false], ['a.pptx', true]] as const) {
      render(() => <OfficeView ctx={ctxOf(data(n), () => new Promise(() => {}))} />)
      const frame = document.querySelector('iframe')!
      const page = new DOMParser().parseFromString(frame.getAttribute('srcdoc')!, 'text/html')
      const policy = page.querySelector('meta[http-equiv="Content-Security-Policy"]')!.getAttribute('content')!
      expect(policy).toContain("default-src 'none'") // no script-src: nothing can run, whatever the sandbox says
      expect(policy).not.toContain('script-src')
      expect(page.querySelector('base')!.getAttribute('href')).toBe('about:srcdoc')
      expect(frame.getAttribute('sandbox')!.split(' ').includes('allow-scripts')).toBe(scripts)
      expect(frame.getAttribute('sandbox')).not.toContain('top-navigation')
      cleanup()
    }
  })
})

describe('guardLinks', () => {
  it('keeps web, mail and in-document links only, also in what is drawn later, and drops frames', async () => {
    const root = document.createElement('div')
    root.innerHTML = '<a id="ok" href="https://e.com/">1</a><a id="js" href="javascript:alert(1)">2</a><a id="tab" href="java\tscript:alert(1)">3</a><a id="in" href="#x">4</a><iframe srcdoc="x"></iframe>'
    const stop = guardLinks(root)
    const href = (id: string) => root.querySelector(`#${id}`)!.getAttribute('href')
    expect([href('ok'), href('js'), href('tab'), href('in')]).toEqual(['https://e.com/', null, null, '#x'])
    expect(root.querySelector('#ok')!.getAttribute('target')).toBe('_blank')
    expect(root.querySelector('iframe')).toBeNull()
    const late = document.createElement('p')
    late.innerHTML = '<svg><a id="svg" xlink:href="javascript:alert(1)"></a></svg><a id="data" href="data:text/html,x">5</a>'
    root.append(late)
    root.querySelector('#ok')!.setAttribute('href', 'javascript:alert(2)')
    await waitFor(() => expect([href('data'), href('ok')]).toEqual([null, null]))
    expect(root.querySelector('#svg')!.attributes.length).toBe(1)
    stop()
  })
})

describe('detachSvg', () => {
  it('gives SVG pictures an address that is not of this site, and leaves the others alone', async () => {
    vi.stubGlobal('fetch', vi.fn(async (u: string) => ({ blob: async () => ({ type: u.endsWith('s') ? 'image/svg+xml' : 'image/png', text: async () => '<svg/>' }) })))
    const root = document.createElement('div')
    const stop = detachSvg(root)
    root.innerHTML = '<img id="s" src="blob:s"><img id="p" src="blob:p">'
    await waitFor(() => expect(root.querySelector('#s')!.getAttribute('src')).toBe('data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E'))
    expect(root.querySelector('#p')!.getAttribute('src')).toBe('blob:p')
    stop()
  })
})

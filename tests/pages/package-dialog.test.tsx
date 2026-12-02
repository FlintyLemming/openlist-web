import { cleanup, fireEvent, screen, waitFor, within } from '@solidjs/testing-library'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpError } from '~/api/raw'
import type { FsListData, Obj } from '~/api/types'
import { setLocale } from '~/i18n'
import { ZipError } from '~/lib/zip'
import { resetAccount } from '~/state/session'
import { readZip } from '../lib/zip-reader'

const ops = vi.hoisted(() => ({
  copyLines: vi.fn(async () => {}),
  saveLink: vi.fn(),
}))

vi.mock('~/pages/files/fileOps', async (orig) => ({
  ...(await orig<typeof import('~/pages/files/fileOps')>()),
  copyLines: ops.copyLines,
  saveLink: ops.saveLink,
}))

type PkgMod = typeof import('~/pages/files/package/PackageDialog')
let packageDownload: PkgMod['packageDownload']

const enc = (s: string) => new TextEncoder().encode(s)
const f = (name: string, size = 1, sign = 's'): Obj => ({
  name, size, is_dir: false, modified: '2026-12-01T10:00:00Z', created: '', sign, thumb: '', type: 0,
})
const d = (name: string): Obj => ({ ...f(name, 0, ''), is_dir: true })
const listing = (objs: Obj[]) => ({
  code: 200,
  message: '',
  data: { content: objs, total: objs.length, readme: '', header: '', write: false, provider: 'Local' } as FsListData,
})
const streamOf = (s: string) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(enc(s))
      c.close()
    },
  })

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function fakeWritable() {
  const chunks: Uint8Array[] = []
  const abort = vi.fn()
  const close = vi.fn()
  const stream = new WritableStream<Uint8Array>({
    write(chunk) {
      chunks.push(new Uint8Array(chunk))
    },
    close() {
      close()
    },
    abort(reason) {
      abort(reason)
    },
  }) as unknown as FileSystemWritableFileStream
  return {
    stream,
    abort,
    close,
    bytes: () => Buffer.concat(chunks),
  }
}

function enablePicker(target: FileSystemWritableFileStream) {
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true })
  window.showSaveFilePicker = vi.fn(async () => ({
    createWritable: async () => target,
  }) as unknown as FileSystemFileHandle)
}

function disablePicker() {
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true })
  delete window.showSaveFilePicker
}

beforeAll(async () => {
  const mod = await import('~/pages/files/package/PackageDialog')
  packageDownload = mod.packageDownload
})

beforeEach(() => {
  vi.clearAllMocks()
  disablePicker()
})

afterEach(async () => {
  cleanup()
  delete window.showSaveFilePicker
  document.body.innerHTML = ''
  await setLocale('zh-CN')
})

describe('PackageDialog', () => {
  it('lists, then offers what this browser can do', async () => {
    const waitList = deferred<ReturnType<typeof listing>>()
    const source = {
      list: vi.fn(() => waitList.promise),
      link: (pf: { path: string }) => `http://example.com/d${pf.path}`,
      open: vi.fn(),
    }

    const done = packageDownload({ dir: '/', objs: [d('d')], source })
    expect(await screen.findByText(/正在列出文件…/)).toBeTruthy()

    waitList.resolve(listing([f('x.txt', 3), f('y.txt', 7)]))
    expect(await screen.findByText('共 2 个文件，10 B')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '保存为 ZIP…' })).toBeNull()
    expect(screen.getByRole('button', { name: '逐个下载（2 个文件）' })).toBeTruthy()
    const copyBtn = screen.getByRole('button', { name: '复制全部直链' })
    expect(copyBtn).toBeTruthy()
    expect(screen.getByText(/不能边下载边存成 ZIP/)).toBeTruthy()

    fireEvent.click(copyBtn)
    await waitFor(() => expect(ops.copyLines).toHaveBeenCalledWith(['http://example.com/d/d/x.txt', 'http://example.com/d/d/y.txt']))

    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    await done
  })

  it('streams the zip to the file the user picked, then closes', async () => {
    const target = fakeWritable()
    enablePicker(target.stream)
    const gate = deferred<void>()
    const source = {
      list: vi.fn(async () => listing([f('x.txt', 3), f('y.txt', 7)])),
      link: (pf: { path: string }) => `http://example.com/d${pf.path}`,
      open: vi.fn(async (pf: { zipName: string }) => {
        if (pf.zipName.endsWith('x.txt')) {
          return new ReadableStream<Uint8Array>({
            async pull(c) {
              await gate.promise
              c.enqueue(enc('abc'))
              c.close()
            },
          })
        }
        return streamOf('1234567')
      }),
    }

    const done = packageDownload({ dir: '/', objs: [d('d')], source })
    const saveBtn = await screen.findByRole('button', { name: '保存为 ZIP…' })
    fireEvent.click(saveBtn)

    expect(await screen.findByRole('progressbar')).toBeTruthy()
    expect(await screen.findByText(/第 1 \/ 2 个：/)).toBeTruthy()

    gate.resolve()
    await done

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await screen.findByText('已保存 d.zip')).toBeTruthy()
    const entries = readZip(target.bytes())
    expect(entries.map((e) => e.name)).toEqual(['d/x.txt', 'd/y.txt'])
    expect(new TextDecoder().decode(entries[0]!.data)).toBe('abc')
    expect(new TextDecoder().decode(entries[1]!.data)).toBe('1234567')
  })

  it('a failing file stops everything and drops the half-written file', async () => {
    const target = fakeWritable()
    enablePicker(target.stream)
    const source = {
      list: vi.fn(async () => listing([f('x.txt', 3), f('y.txt', 7)])),
      link: (pf: { path: string }) => `http://example.com/d${pf.path}`,
      open: vi.fn(async (pf: { zipName: string }) => {
        if (pf.zipName.endsWith('y.txt')) throw new HttpError(403)
        return streamOf('abc')
      }),
    }

    const done = packageDownload({ dir: '/', objs: [d('d')], source })
    fireEvent.click(await screen.findByRole('button', { name: '保存为 ZIP…' }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('y.txt：存储不允许通过服务器读取（HTTP 403）')
    expect(target.abort).toHaveBeenCalled()

    const foot = screen.getByRole('dialog').querySelector<HTMLElement>('.dlg-foot')!
    expect(within(foot).getAllByRole('button').map((b) => b.textContent?.trim())).toEqual(['关闭'])
    fireEvent.click(within(foot).getByRole('button', { name: '关闭' }))
    await done
  })

  it('closing while writing asks first and then cancels', async () => {
    const target = fakeWritable()
    enablePicker(target.stream)
    const source = {
      list: vi.fn(async () => listing([f('x.txt', 3)])),
      link: (pf: { path: string }) => `http://example.com/d${pf.path}`,
      open: vi.fn(async (_pf, signal: AbortSignal) => new ReadableStream<Uint8Array>({
        pull() {
          return new Promise((_res, rej) => {
            signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')), { once: true })
          })
        },
      })),
    }

    const done = packageDownload({ dir: '/', objs: [d('d')], source })
    fireEvent.click(await screen.findByRole('button', { name: '保存为 ZIP…' }))
    await screen.findByRole('progressbar')

    const dlg = screen.getByRole('dialog')
    fireEvent.keyDown(dlg, { key: 'Escape' })
    expect(await screen.findByText('停止打包下载？')).toBeTruthy()
    expect(target.abort).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '确定' }))
    await done
    expect(target.abort).toHaveBeenCalled()
  })

  it('a folder that cannot be listed is reported with its path', async () => {
    const source = {
      list: vi.fn(async () => ({
        code: 403,
        message: 'password is incorrect or you have no permission',
        data: null as never,
      })),
      link: () => '',
      open: vi.fn(),
    }

    const done = packageDownload({ dir: '/a', objs: [d('d')], source })
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('无法列出 /a/d：password is incorrect or you have no permission')

    const foot = screen.getByRole('dialog').querySelector<HTMLElement>('.dlg-foot')!
    fireEvent.click(within(foot).getByRole('button', { name: '关闭' }))
    await done
  })

  it('signing out cancels a running package download', async () => {
    const target = fakeWritable()
    enablePicker(target.stream)
    const source = {
      list: vi.fn(async () => listing([f('x.txt', 3)])),
      link: () => '',
      open: vi.fn(async (_pf, signal: AbortSignal) => new ReadableStream<Uint8Array>({
        pull() {
          return new Promise((_res, rej) => {
            signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')), { once: true })
          })
        },
      })),
    }

    const done = packageDownload({ dir: '/', objs: [d('d')], source })
    fireEvent.click(await screen.findByRole('button', { name: '保存为 ZIP…' }))
    await screen.findByRole('progressbar')

    resetAccount()
    await done
    expect(target.abort).toHaveBeenCalled()
  })

  it('fileSpaceSource reads via /p with force and auth token', async () => {
    const mod = await import('~/pages/files/package/PackageDialog')
    const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    try {
      const src = mod.fileSpaceSource()
      await src.open({ zipName: 'a.txt', path: '/文档/a.txt', size: 2, modified: '', sign: 'sg' }, new AbortController().signal)
      expect(fetchMock).toHaveBeenLastCalledWith(
        `${location.origin}/p/%E6%96%87%E6%A1%A3/a.txt?sign=sg&force`,
        expect.objectContaining({ headers: {} }),
      )
      await src.open({ zipName: 'b.txt', path: '/文档/b.txt', size: 2, modified: '', sign: '' }, new AbortController().signal)
      expect(fetchMock).toHaveBeenLastCalledWith(
        `${location.origin}/p/%E6%96%87%E6%A1%A3/b.txt?force`,
        expect.objectContaining({ headers: {} }),
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('localizes ZipError codes and uses locale-appropriate colon for generic write errors', async () => {
    const runWith = async (err: Error, saveLabel: string, closeLabel: string) => {
      const target = fakeWritable()
      enablePicker(target.stream)
      const source = {
        list: vi.fn(async () => listing([f('big.bin', 3)])),
        link: () => '',
        open: vi.fn(async () => { throw err }),
      }
      const done = packageDownload({ dir: '/', objs: [d('d')], source })
      fireEvent.click(await screen.findByRole('button', { name: saveLabel }))
      const text = (await screen.findByRole('alert')).textContent ?? ''
      const foot = screen.getByRole('dialog').querySelector<HTMLElement>('.dlg-foot')!
      fireEvent.click(within(foot).getByRole('button', { name: closeLabel }))
      await done
      return text
    }

    await setLocale('zh-CN')
    expect(await runWith(new ZipError('entry_too_large', 'd/big.bin'), '保存为 ZIP…', '关闭')).toBe('big.bin：文件大小超过 4 GiB（ZIP 限制）')
    expect(await runWith(new ZipError('missing_opener', 'd/big.bin'), '保存为 ZIP…', '关闭')).toBe('big.bin：无法打开文件流')
    expect(await runWith(new Error('disk full'), '保存为 ZIP…', '关闭')).toBe('big.bin：disk full')

    await setLocale('en')
    expect(await runWith(new ZipError('entry_too_large', 'd/big.bin'), 'Save as ZIP…', 'Close')).toBe('big.bin: file exceeds 4 GiB ZIP limit')
    expect(await runWith(new ZipError('missing_opener', 'd/big.bin'), 'Save as ZIP…', 'Close')).toBe('big.bin: could not open file stream')
    expect(await runWith(new Error('disk full'), 'Save as ZIP…', 'Close')).toBe('big.bin: disk full')
  })
})

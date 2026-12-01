import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'
import { collect, CollectError, zipNameFor } from '~/pages/files/package/collect'
import { canStreamToDisk, oneByOne, pickZipTarget } from '~/pages/files/package/save'

const ops = vi.hoisted(() => ({ saveLink: vi.fn() }))
vi.mock('~/pages/files/fileOps', async (orig) => ({
  ...(await orig<typeof import('~/pages/files/fileOps')>()),
  saveLink: ops.saveLink,
}))

afterEach(() => {
  vi.clearAllMocks()
  delete window.showSaveFilePicker
})

const f = (name: string, size = 1, sign = 's'): Obj => ({
  name, size, is_dir: false, modified: '2026-12-01T10:00:00Z', created: '', sign, thumb: '', type: 0,
})
const d = (name: string): Obj => ({ ...f(name, 0, ''), is_dir: true })
const listing = (objs: Obj[]) => ({
  code: 200, message: '', data: { content: objs, total: objs.length, readme: '', header: '', write: false, provider: 'Local' },
})

describe('package collect', () => {
  it('walks folders depth-first in listing order and names entries below the chosen folder', async () => {
    const list = vi.fn(async (p: string) => listing(p === '/a/d' ? [f('y.txt', 7), d('e')] : []))
    const counts: number[] = []
    const plan = await collect('/a', [d('d'), f('x.txt', 3)], {
      list,
      signal: new AbortController().signal,
      onCount: (n) => counts.push(n),
    })
    expect(plan.files.map((x) => [x.zipName, x.path, x.size, x.sign])).toEqual([
      ['d/y.txt', '/a/d/y.txt', 7, 's'],
      ['x.txt', '/a/x.txt', 3, 's'],
    ])
    expect(plan.emptyDirs).toEqual(['d/e/'])
    expect(plan.bytes).toBe(10)
    expect(list.mock.calls.map((c) => c[0])).toEqual(['/a/d', '/a/d/e'])
    expect(counts.at(-1)).toBe(2)
  })

  it('stops at the first folder it cannot list', async () => {
    const list = vi.fn(async () => ({
      code: 403,
      message: 'password is incorrect or you have no permission',
      data: null as never,
    }))
    const p = collect('/a', [d('d')], { list, signal: new AbortController().signal })
    await expect(p).rejects.toBeInstanceOf(CollectError)
    await expect(p).rejects.toMatchObject({ path: '/a/d', message: 'password is incorrect or you have no permission' })
  })

  it('an empty chosen folder is an entry of its own', async () => {
    const plan = await collect('/a', [d('d')], {
      list: async () => listing([]),
      signal: new AbortController().signal,
    })
    expect(plan.emptyDirs).toEqual(['d/'])
    expect(plan.files).toEqual([])
  })

  it('throws AbortError when the signal aborts', async () => {
    const ctrl = new AbortController()
    ctrl.abort()
    await expect(collect('/a', [d('d')], { list: vi.fn(), signal: ctrl.signal })).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('picks a zip name from the selection, parent folder, or fallback', () => {
    expect(zipNameFor('/a/b', [d('d')], 'OpenList')).toBe('d.zip')
    expect(zipNameFor('/a/b', [f('x.txt'), f('y')], 'OpenList')).toBe('b.zip')
    expect(zipNameFor('/', [f('x.txt'), f('y')], 'OpenList')).toBe('OpenList.zip')
  })

  it('requires both showSaveFilePicker and a secure context to stream to disk', () => {
    const picker = vi.fn()
    expect(canStreamToDisk({ showSaveFilePicker: picker, isSecureContext: true } as unknown as Window)).toBe(true)
    expect(canStreamToDisk({ showSaveFilePicker: picker, isSecureContext: false } as unknown as Window)).toBe(false)
    expect(canStreamToDisk({ isSecureContext: true } as unknown as Window)).toBe(false)
  })

  it('returns null when the user cancels the native save picker', async () => {
    window.showSaveFilePicker = vi.fn(async () => { throw new DOMException('cancelled', 'AbortError') })
    await expect(pickZipTarget('d.zip')).resolves.toBeNull()
  })

  it('triggers one-by-one downloads using file basenames', async () => {
    const files = [
      { zipName: 'd/x.txt', path: '/a/d/x.txt', size: 1, modified: '', sign: 's1' },
      { zipName: 'd/y.txt', path: '/a/d/y.txt', size: 2, modified: '', sign: 's2' },
    ]
    await oneByOne(files, (x) => `http://h/d${x.path}?sign=${x.sign}`, 0)
    expect(ops.saveLink.mock.calls).toEqual([
      ['http://h/d/a/d/x.txt?sign=s1', 'x.txt'],
      ['http://h/d/a/d/y.txt?sign=s2', 'y.txt'],
    ])
  })
})

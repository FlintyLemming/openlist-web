import { describe, expect, it, vi } from 'vitest'
import type { Resp } from '~/api/http'
import type { FsGetData, FsListData, Obj } from '~/api/types'
import { createShareStore, sharePath } from '~/pages/share/shareStore'

const ok = <T,>(data: T): Resp<T> => ({ code: 200, message: 'success', data })
const F = (name: string, is_dir = false): Obj => ({ name, size: 1, is_dir, modified: '', created: '', sign: '', thumb: '', type: 0 })
const G = (o: Obj, raw_url = ''): FsGetData => ({ ...o, raw_url, readme: '', header: '', provider: 'unknown', related: null })
const listing = (objs: Obj[]): Resp<FsListData> => ok({ content: objs, total: objs.length, readme: '# hi', header: '<b>h</b>', write: false, provider: 'unknown' })

type GetFn = (path: string, pwd: string, signal: AbortSignal) => Promise<Resp<FsGetData>>
type ListFn = (path: string, pwd: string, signal: AbortSignal) => Promise<Resp<FsListData>>

let codes: Record<string, string> = {}
const mk = (get: GetFn, list: ListFn) =>
  createShareStore({
    get,
    list,
    codes: { read: (s) => codes[s] ?? '', write: (s, c) => void (codes[s] = c) },
  })

describe('shareStore', () => {
  it('builds unencoded backend share paths', () => {
    expect(sharePath('VBmIstNM', '/')).toBe('/@s/VBmIstNM')
    expect(sharePath('中文', '/sub/a.txt')).toBe('/@s/中文/sub/a.txt')
  })

  it('asks for the code on 403 and remembers it once it works', async () => {
    codes = {}
    const get = vi.fn<GetFn>(async (_p, pwd) => (pwd === 'abc12' ? ok(G(F('_p2probe', true))) : { code: 403, message: 'wrong share code', data: null as unknown as FsGetData }))
    const list = vi.fn<ListFn>(async () => listing([F('sub', true), F('a.txt')]))
    const s = mk(get, list)
    await s.open('VBmIstNM', '/')
    expect(get).toHaveBeenCalledWith('/@s/VBmIstNM', '', expect.any(AbortSignal))
    expect(s.state()).toEqual({ kind: 'code', wrong: false })
    await s.submitCode('nope')
    expect(s.state()).toEqual({ kind: 'code', wrong: true })
    expect(codes).toEqual({})
    await s.submitCode('abc12')
    expect(s.state()).toEqual({ kind: 'folder' })
    expect(codes).toEqual({ VBmIstNM: 'abc12' })
    expect(list).toHaveBeenLastCalledWith('/@s/VBmIstNM', 'abc12', expect.any(AbortSignal))
    expect(s.listing()).toEqual({ path: '/', objs: [F('sub', true), F('a.txt')], readme: '# hi', header: '<b>h</b>' })
    expect(s.name()).toBe('_p2probe')
  })

  it('shows a single-file share as that file: its root cannot be listed', async () => {
    codes = {}
    const file = G(F('config.json'), 'http://localhost:5299/sd/StYXMbZS/')
    const list = vi.fn<ListFn>()
    const s = mk(vi.fn<GetFn>(async () => ok(file)), list)
    await s.open('StYXMbZS', '/')
    expect(s.state()).toEqual({ kind: 'file', obj: file })
    expect(list).not.toHaveBeenCalled()
    expect(s.name()).toBe('config.json')
  })

  it('tells a share that is gone from a failure worth retrying', async () => {
    codes = {}
    for (const [code, message, gone] of [
      [500, 'the share does not exist', true],
      [500, 'the share has expired or is no longer valid', true],
      [400, 'invalid share id', true],
      [0, '无法连接到服务器', false],
      [500, 'failed get storage: x', false],
    ] as const) {
      const s = mk(vi.fn<GetFn>(async () => ({ code, message, data: null as unknown as FsGetData })), vi.fn<ListFn>())
      await s.open('x', '/')
      expect(s.state()).toEqual({ kind: 'failed', code, message, gone })
    }
  })

  it('does not name a multi-file share after its made-up root', async () => {
    codes = {}
    const s = mk(
      vi.fn<GetFn>(async () => ok(G({ ...F('VBmIstNM', true), modified: '0001-01-01T00:00:00Z' }))),
      vi.fn<ListFn>(async () => listing([F('a'), F('b')])),
    )
    await s.open('VBmIstNM', '/')
    expect(s.name()).toBe('')
  })

  it('opens a known sub-folder without asking fs/get; a deep link asks the root once for the name', async () => {
    codes = {}
    const get = vi.fn<GetFn>(async (p) => ok(G(F(p === '/@s/S' ? 'root' : 'sub', true))))
    const list = vi.fn<ListFn>(async () => listing([]))
    const s = mk(get, list)
    await s.open('S', '/sub')
    expect(get.mock.calls.map((c) => c[0])).toEqual(['/@s/S/sub', '/@s/S'])
    expect(s.name()).toBe('root')
    await s.open('S', '/sub/inner', { knownDir: true })
    expect(get).toHaveBeenCalledTimes(2)
    expect(list).toHaveBeenLastCalledWith('/@s/S/sub/inner', '', expect.any(AbortSignal))
  })

  it('drops the answer for a folder the user already left', async () => {
    codes = {}
    let resolveFirst!: (v: Resp<FsListData>) => void
    const firstList = new Promise<Resp<FsListData>>((r) => {
      resolveFirst = r
    })
    const get = vi.fn<GetFn>(async () => ok(G(F('root', true))))
    const list = vi.fn<ListFn>((p) => (p === '/@s/S/slow' ? firstList : Promise.resolve(listing([F('fresh.txt')]))))
    const s = mk(get, list)

    const p1 = s.open('S', '/slow', { knownDir: true })
    const p2 = s.open('S', '/fast', { knownDir: true })
    await p2
    expect(s.listing()?.path).toBe('/fast')
    expect(s.listing()?.objs.map((o) => o.name)).toEqual(['fresh.txt'])

    resolveFirst(listing([F('stale.txt')]))
    await p1
    expect(s.listing()?.path).toBe('/fast')
    expect(s.listing()?.objs.map((o) => o.name)).toEqual(['fresh.txt'])
  })
})

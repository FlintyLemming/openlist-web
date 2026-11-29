import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const obj = (name: string, is_dir = false): Obj => ({
  name, size: 1, is_dir, modified: '2024-01-01T00:00:00Z', created: '2024-01-01T00:00:00Z', sign: '', thumb: '', type: 0,
})
const ok = (names: string[], extra: object = {}) => ({
  code: 200, message: 'success',
  data: { content: names.map((n) => obj(n)), total: names.length, readme: '', header: '', write: true, provider: 'Local', ...extra },
})

type Args = { path: string; password?: string; page?: number; perPage?: number; refresh?: boolean }
let createDirStore: typeof import('~/state/files').createDirStore
let passwordFor: typeof import('~/state/files').passwordFor

beforeEach(async () => {
  sessionStorage.clear()
  vi.resetModules()
  ;({ createDirStore, passwordFor } = await import('~/state/files'))
})

const flush = () => new Promise((r) => setTimeout(r, 0))
const deps = (list: (a: Args, s?: AbortSignal) => Promise<unknown>, extra: object = {}) =>
  ({ list: list as never, hideRules: () => [], pageSize: () => 30, ...extra })

describe('dir store', () => {
  it('serves cached listing immediately then revalidates', async () => {
    let n = 0
    const list = vi.fn(async () => ok(n++ === 0 ? ['a.txt'] : ['b.txt']))
    const s = createDirStore(deps(list))
    await s.open('/a')
    expect(s.data()!.objs.map((o) => o.name)).toEqual(['a.txt'])
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    list.mockImplementationOnce(async () => {
      await gate
      return ok(['b.txt'])
    })
    const p = s.open('/a')
    expect(s.state().kind).toBe('ready')
    expect(s.data()!.objs.map((o) => o.name)).toEqual(['a.txt'])
    release()
    await p
    expect(s.data()!.objs.map((o) => o.name)).toEqual(['b.txt'])
  })

  it('aborts the previous request when opening another path', async () => {
    const signals: AbortSignal[] = []
    const list = vi.fn((_a: Args, sig?: AbortSignal) => {
      signals.push(sig!)
      return new Promise((r) => sig!.addEventListener('abort', () => r({ code: -1, message: 'aborted', data: null })))
    })
    const s = createDirStore(deps(list))
    void s.open('/a')
    void s.open('/b')
    await flush()
    expect(signals[0]!.aborted).toBe(true)
    expect(signals[1]!.aborted).toBe(false)
    expect(s.state().kind).toBe('loading')
  })

  it('maps 403 password error to need-password and retries with the stored password', async () => {
    const list = vi.fn(async (a: Args) =>
      a.password === 'p' ? ok(['x']) : { code: 403, message: 'password is incorrect or you have no permission', data: null })
    const s = createDirStore(deps(list))
    await s.open('/a')
    expect(s.state().kind).toBe('need-password')
    await s.submitPassword('p')
    expect(list.mock.calls.at(-1)![0].password).toBe('p')
    expect(s.state().kind).toBe('ready')
    await s.open('/a/b')
    expect(list.mock.calls.at(-1)![0]).toMatchObject({ path: '/a/b', password: 'p' })
  })

  it('keeps need-password (never loading) while a wrong password is retried', async () => {
    const list = vi.fn(async (_a: Args) => ({ code: 403, message: 'password is incorrect', data: null }))
    const s = createDirStore(deps(list))
    await s.open('/a')
    const kinds: string[] = []
    const p = s.submitPassword('bad')
    kinds.push(s.state().kind)
    await p
    kinds.push(s.state().kind)
    expect(kinds).toEqual(['need-password', 'need-password'])
    await s.open('/a/b')
    expect(list.mock.calls.at(-1)![0]).toMatchObject({ password: '' })
  })

  it('maps storage-not-found to no-storage', async () => {
    for (const message of ['please add a storage first', 'storage not found']) {
      const s = createDirStore(deps(async () => ({ code: 500, message, data: null })))
      await s.open('/')
      expect(s.state().kind).toBe('no-storage')
    }
  })

  it('storage-not-found below the root is a plain error', async () => {
    const s = createDirStore(deps(async () => ({ code: 500, message: 'storage not found', data: null })))
    await s.open('/xyz')
    expect(s.state()).toEqual({ kind: 'error', message: 'storage not found', code: 500 })
  })

  it('loadMore failure surfaces as an error toast with retry', async () => {
    const { toast } = await import('~/ui/Toast')
    const spy = vi.spyOn(toast, 'error').mockImplementation(() => {})
    let fail = false
    const list = vi.fn(async (a: Args) =>
      fail && (a.page ?? 1) > 1 ? { code: 500, message: 'boom', data: null } : ok(['1', '2'], { total: 5 }))
    const s = createDirStore(deps(list, { pageSize: () => 2 }))
    await s.open('/a')
    fail = true
    await s.loadMore()
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0]![0]).toContain('boom')
    expect(s.data()!.objs).toHaveLength(2)
    fail = false
    spy.mock.calls[0]![1]!.onClick()
    await flush()
    expect(s.data()!.objs).toHaveLength(4)
  })

  it('maps network error to error state; retry reloads', async () => {
    let fail = true
    const list = vi.fn(async () => (fail ? { code: 0, message: 'Failed to fetch', data: null } : ok(['a'])))
    const s = createDirStore(deps(list))
    await s.open('/a')
    expect(s.state()).toEqual({ kind: 'error', message: 'Failed to fetch', code: 0 })
    fail = false
    await s.retry()
    expect(list).toHaveBeenCalledTimes(2)
    expect(s.state().kind).toBe('ready')
  })

  it('applies hide_files rules', async () => {
    const s = createDirStore(deps(async () => ok(['README.md', 'a.txt']), { hideRules: () => [/\/README.md/i] }))
    await s.open('/a')
    expect(s.data()!.objs.map((o) => o.name)).toEqual(['a.txt'])
    expect(s.data()!.allObjs.map((o) => o.name)).toEqual(['README.md', 'a.txt'])
  })

  it('load_more appends the next page', async () => {
    const pages: Record<number, string[]> = { 1: ['1', '2'], 2: ['3', '4'], 3: ['5'] }
    const list = vi.fn(async (a: Args) => ok(pages[a.page ?? 1]!, { total: 5 }))
    const s = createDirStore(deps(list, { pageSize: () => 2 }))
    await s.open('/a')
    expect(s.data()!.hasMore).toBe(true)
    await s.loadMore()
    expect(s.data()!.objs).toHaveLength(4)
    expect(s.data()!.hasMore).toBe(true)
    await s.loadMore()
    expect(s.data()!.objs).toHaveLength(5)
    expect(s.data()!.hasMore).toBe(false)
  })

  it('a load-more overtaken by a reload of the listing does not block later load-mores', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    let held = true
    const list = vi.fn(async (a: Args) => {
      if ((a.page ?? 1) === 1) return ok(['1', '2'], { total: 4 })
      if (held) {
        held = false
        await gate
      }
      return ok(['3', '4'], { total: 4 })
    })
    const s = createDirStore(deps(list, { pageSize: () => 2 }))
    await s.open('/a')
    const stale = s.loadMore()
    await s.submitPassword('pw') // reloads page 1 while the load-more is in flight
    release()
    await stale
    expect(s.data()!.objs).toHaveLength(2) // the stale page is dropped
    await s.loadMore()
    expect(s.data()!.objs.map((o) => o.name)).toEqual(['1', '2', '3', '4'])
  })

  it('a stale load-more finishing does not unblock the one in flight for the new folder', async () => {
    const gates: (() => void)[] = []
    const list = vi.fn(async (a: Args) => {
      if ((a.page ?? 1) === 1) return ok(['1', '2'], { total: 4 })
      await new Promise<void>((r) => gates.push(r))
      return ok(['3', '4'], { total: 4 })
    })
    const s = createDirStore(deps(list, { pageSize: () => 2 }))
    await s.open('/a')
    const a = s.loadMore()
    await s.open('/b')
    const b = s.loadMore()
    await flush()
    gates[0]!() // /a's page 2 arrives late
    await a
    void s.loadMore() // must not start a second page-2 request for /b
    await flush()
    expect(list.mock.calls.filter(([x]) => x.path === '/b' && x.page === 2)).toHaveLength(1)
    gates[1]!()
    await b
    expect(s.data()!.objs.map((o) => o.name)).toEqual(['1', '2', '3', '4'])
  })

  it('invalidate drops cache so the next open shows loading', async () => {
    const list = vi.fn(async () => ok(['a']))
    const s = createDirStore(deps(list))
    await s.open('/a')
    s.invalidate('/a')
    const p = s.open('/a')
    expect(s.state().kind).toBe('loading')
    await p
  })
})

describe('passwordFor', () => {
  it('picks the nearest ancestor-or-self', () => {
    const m = { '/a': 'x', '/a/b': 'y' }
    expect(passwordFor('/a/b/c', m)).toBe('y')
    expect(passwordFor('/a/b', m)).toBe('y')
    expect(passwordFor('/a', m)).toBe('x')
    expect(passwordFor('/z', m)).toBe('')
  })

  describe('silent reload', () => {
    it('keeps the listing and ready state while loading, then swaps the objs in place', async () => {
      let n = 0
      const list = vi.fn(async () => ok(n++ === 0 ? ['a', 'b'] : ['a']))
      const s = createDirStore(deps(list))
      await s.open('/d')
      const first = s.data()
      let release!: () => void
      const gate = new Promise<void>((r) => (release = r))
      list.mockImplementationOnce(async () => {
        await gate
        return ok(['a'])
      })
      const p = s.open('/d', { refresh: true, silent: true })
      await flush()
      expect(s.state().kind).toBe('ready')
      expect(s.data()).toBe(first)
      release()
      await p
      expect(s.state().kind).toBe('ready')
      expect(s.data()!.objs.map((o) => o.name)).toEqual(['a'])
    })

    it('keeps the old listing when the silent request fails', async () => {
      const list = vi.fn(async () => ok(['a']))
      const s = createDirStore(deps(list))
      await s.open('/d')
      list.mockResolvedValueOnce({ code: 500, message: 'boom', data: null } as never)
      await s.open('/d', { refresh: true, silent: true })
      expect(s.state().kind).toBe('ready')
      expect(s.data()!.objs.map((o) => o.name)).toEqual(['a'])
    })

    it('re-fetches every page shown so far in one request (load-more)', async () => {
      const list = vi.fn(async (a: Args) => ok(['a', 'b', 'c', 'd'].slice(0, a.perPage), { total: 10 }))
      const s = createDirStore(deps(list, { pageSize: () => 2 }))
      await s.open('/d')
      await s.loadMore()
      expect(s.data()!.page).toBe(2)
      await s.open('/d', { refresh: true, silent: true, span: 2 })
      expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, perPage: 4 }), expect.anything())
      expect(s.data()!.page).toBe(2)
      expect(s.data()!.objs).toHaveLength(4)
    })
  })

  it('invalidateTree drops a folder and everything beneath it, but not a sibling with the same prefix', async () => {
    const list = vi.fn(async () => ok(['a']))
    const s = createDirStore(deps(list))
    for (const p of ['/a/X', '/a/X/sub', '/a/Xy']) await s.open(p)
    s.invalidateTree('/a/X')
    list.mockImplementation(() => new Promise(() => {})) // never answers: what is on screen comes from the cache or nowhere
    void s.open('/a/X')
    expect(s.state().kind).toBe('loading')
    void s.open('/a/X/sub')
    expect(s.state().kind).toBe('loading')
    void s.open('/a/Xy')
    expect(s.state().kind).toBe('ready')
  })
})

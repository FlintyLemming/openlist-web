import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'
import { announcementKey, filterByName, resultObj, stripBase } from '~/lib/search'
import { readmeSource } from '~/pages/files/readme'
import type { DirData } from '~/state/files'

const mk = (name: string, is_dir = false): Obj => ({ name, size: 1, is_dir, modified: '', created: '', sign: '', thumb: '', type: 0 })
const dirWith = (p: Partial<DirData>): DirData =>
  ({ path: '/a', objs: [], allObjs: [], total: 0, readme: '', header: '', write: false, provider: '', page: 1, hasMore: false, ...p }) as DirData

describe('pure helpers', () => {
  it('filterByName matches case-insensitive substrings and returns the same array for an empty query', () => {
    expect(filterByName([{ name: 'Show.S01E01.mkv' }, { name: 'poster.jpg' }], 's01').map((o) => o.name)).toEqual(['Show.S01E01.mkv'])
    const all = [{ name: 'a' }]
    expect(filterByName(all, '')).toBe(all)
    expect(filterByName(all, '  ')).toBe(all)
  })

  it('announcementKey is stable per content', () => {
    expect(announcementKey('hello')).toBe(announcementKey('hello'))
    expect(announcementKey('hello')).not.toBe(announcementKey('hello!'))
  })

  it('readmeSource prefers the API readme, then README.md from the unfiltered list when autorender is on', () => {
    expect(readmeSource(dirWith({ readme: '# hi' }), [], true)).toEqual({ kind: 'inline', text: '# hi' })
    expect(readmeSource(dirWith({ readme: '' }), [mk('README.md')], true)).toMatchObject({ kind: 'file' })
    expect(readmeSource(dirWith({ readme: '' }), [mk('readme.md')], true)).toMatchObject({ kind: 'file' })
    expect(readmeSource(dirWith({ readme: '' }), [mk('README.md')], false)).toBeNull()
    expect(readmeSource(dirWith({ readme: '' }), [mk('README.md', true)], true)).toBeNull()
  })

  it('stripBase drops the user base path from a result parent', () => {
    expect(stripBase('/data/media', '/data')).toBe('/media')
    expect(stripBase('/data', '/data')).toBe('/')
    expect(stripBase('/media', '/')).toBe('/media')
  })

  it('resultObj names a result by its path below the searched folder', () => {
    const n = { name: 'x.mkv', size: 5, is_dir: false, type: 2, parent: '/data/a/b' }
    expect(resultObj(n, '/data', '/a').name).toBe('b/x.mkv')
    expect(resultObj(n, '/data', '/').name).toBe('a/b/x.mkv')
    expect(resultObj(n, '/', '/a').size).toBe(5)
  })
})

const fsSearch = vi.fn()
vi.mock('~/api/fs', () => ({ fsSearch: (...a: unknown[]) => fsSearch(...a), fsList: vi.fn() }))

const node = (name: string, parent = '/a') => ({ name, size: 1, is_dir: false, type: 0, parent })
const page = (names: string[], total: number) => ({ code: 200, message: '', data: { content: names.map((n) => node(n)), total } })
const defer = <T,>() => {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

describe('search store', () => {
  let create: typeof import('~/state/search').createSearchStore
  beforeEach(async () => {
    fsSearch.mockReset()
    ;({ createSearchStore: create } = await import('~/state/search'))
  })
  const make = () => create({ search: fsSearch as never, password: () => 'pw', base: () => '/' })

  it('loads the first page, then appends the next while more remain', async () => {
    const s = make()
    const first = Array.from({ length: 100 }, (_, i) => `f${i}`)
    fsSearch.mockResolvedValueOnce(page(first, 101)).mockResolvedValueOnce(page(['last'], 101))
    await s.start('/a', 'x')
    expect(fsSearch).toHaveBeenCalledWith(expect.objectContaining({ parent: '/a', keywords: 'x', page: 1, perPage: 100, password: 'pw' }), expect.anything())
    expect(s.objs()).toHaveLength(100)
    expect(s.hasMore()).toBe(true)
    await s.loadMore()
    expect(fsSearch.mock.calls[1]![0]).toMatchObject({ page: 2 })
    expect(s.objs().map((o) => o.name).slice(-2)).toEqual(['f99', 'last'])
    expect(s.hasMore()).toBe(false)
  })

  it('ignores the answer of a superseded search and aborts its request', async () => {
    const s = make()
    const first = defer<unknown>()
    fsSearch.mockReturnValueOnce(first.promise).mockResolvedValueOnce(page(['new'], 1))
    const p1 = s.start('/a', 'old')
    const signal = fsSearch.mock.calls[0]![1] as AbortSignal
    await s.start('/a', 'new')
    expect(signal.aborted).toBe(true)
    first.resolve(page(['old'], 1))
    await p1
    expect(s.objs().map((o) => o.name)).toEqual(['new'])
  })

  it('stop() clears the query and drops late answers', async () => {
    const s = make()
    const d = defer<unknown>()
    fsSearch.mockReturnValueOnce(d.promise)
    const p = s.start('/a', 'x')
    s.stop()
    d.resolve(page(['a'], 1))
    await p
    expect(s.query()).toBeNull()
    expect(s.objs()).toEqual([])
  })

  it('reports a failed first page', async () => {
    const s = make()
    fsSearch.mockResolvedValueOnce({ code: 500, message: 'boom', data: null })
    await s.start('/a', 'x')
    expect(s.status()).toEqual({ kind: 'error', message: 'boom' })
  })
})

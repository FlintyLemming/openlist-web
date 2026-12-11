import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Obj } from '~/api/types'

const fsList = vi.fn()
const fsSearch = vi.fn()
vi.mock('~/api/fs', () => ({ fsList: (...a: unknown[]) => fsList(...a), fsSearch: (...a: unknown[]) => fsSearch(...a) }))

const obj = (name: string, is_dir = false, size = 1): Obj =>
  ({ name, size, is_dir, modified: '2024-01-01T00:00:00Z', created: '', sign: '', thumb: '', type: 0 })
const ok = (objs: Obj[]) => ({ code: 200, message: '', data: { content: objs, total: objs.length, readme: '', header: '', write: true, provider: 'Local' } })

let S: typeof import('~/state/selection')
let dir: typeof import('~/state/files').dir
let setPref: typeof import('~/state/prefs').setPref

beforeEach(async () => {
  fsList.mockReset()
  localStorage.clear()
  vi.resetModules()
  S = await import('~/state/selection')
  ;({ dir } = await import('~/state/files'))
  ;({ setPref } = await import('~/state/prefs'))
})

const names = () => [...S.sel().selected].sort()

describe('selection state', () => {
  it('selects a search hit of the same folder once the results are gone', async () => {
    const { search } = await import('~/state/search')
    fsList.mockResolvedValue(ok([obj('a'), obj('b')]))
    await dir.open('/x')
    fsSearch.mockResolvedValue({ code: 200, message: '', data: { content: [{ name: 'b', size: 1, is_dir: false, type: 0, parent: '/x' }], total: 1 } })
    await search.start('/x', 'b')
    expect(S.visibleOrder()).toEqual(['b'])
    search.stop()
    expect(S.visibleOrder()).toEqual(['a', 'b'])
    S.dispatchSel({ t: 'click', name: 'a' })
    S.dispatchSel({ t: 'click', name: 'b' })
    expect(names()).toEqual(['b'])
  })

  it('selectOnOpen applies to a nested folder and is consumed by that listing only', async () => {
    fsList.mockResolvedValue(ok([obj('sub', true)]))
    await dir.open('/x')
    S.selectOnOpen('/x/sub', 'f')
    fsList.mockResolvedValue(ok([obj('f'), obj('g')]))
    await dir.open('/x/sub')
    expect(names()).toEqual(['f'])
    S.dispatchSel({ t: 'click', name: 'g' })
    await dir.open('/x/sub', { refresh: true })
    expect(names()).toEqual(['g'])
  })

  it('applies the name filter to the visible list and drops selected names it hides', async () => {
    const { setFilterText } = await import('~/state/search')
    fsList.mockResolvedValue(ok([obj('Show.S01E01.mkv'), obj('Show.S01E02.mkv'), obj('poster.jpg')]))
    await dir.open('/x')
    S.dispatchSel({ t: 'all' })
    setFilterText('e02')
    expect(S.visibleOrder()).toEqual(['Show.S01E02.mkv'])
    expect(names()).toEqual(['Show.S01E02.mkv'])
    S.dispatchSel({ t: 'all' })
    expect(S.selectedObjs().map((o) => o.name)).toEqual(['Show.S01E02.mkv'])
    setFilterText('')
    expect(S.visibleOrder()).toHaveLength(3)
  })

  it('orders names by the current sort with folders first, and mixes them when mixFolders is enabled', async () => {
    fsList.mockResolvedValue(ok([obj('b.txt', false, 5), obj('a10.txt', false, 9), obj('a2.txt', false, 7), obj('zdir', true, 6)]))
    await dir.open('/x')
    expect(S.visibleOrder()).toEqual(['zdir', 'a2.txt', 'a10.txt', 'b.txt'])
    setPref('mixFolders', true)
    expect(S.visibleOrder()).toEqual(['a2.txt', 'a10.txt', 'b.txt', 'zdir'])
    setPref('sort', { key: 'size', dir: 'desc' })
    expect(S.visibleOrder()).toEqual(['a10.txt', 'a2.txt', 'zdir', 'b.txt'])
    setPref('mixFolders', false)
    expect(S.visibleOrder()).toEqual(['zdir', 'a10.txt', 'a2.txt', 'b.txt'])
    setPref('sort', { key: null, dir: 'asc' })
    expect(S.visibleOrder()).toEqual(['b.txt', 'a10.txt', 'a2.txt', 'zdir'])
    setPref('mixFolders', true)
    expect(S.visibleOrder()).toEqual(['b.txt', 'a10.txt', 'a2.txt', 'zdir'])
  })

  it('dispatches against the visible order and lists selected objects in that order', async () => {
    fsList.mockResolvedValue(ok([obj('c'), obj('a'), obj('b'), obj('d')]))
    await dir.open('/x')
    S.dispatchSel({ t: 'click', name: 'd' })
    S.dispatchSel({ t: 'range', name: 'b' })
    expect(S.selectedObjs().map((o) => o.name)).toEqual(['b', 'c', 'd'])
    S.dispatchSel({ t: 'toggle', name: 'a' })
    expect(S.selectedObjs().map((o) => o.name)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('prunes on refresh and clears when the directory changes', async () => {
    fsList.mockResolvedValue(ok([obj('a'), obj('b'), obj('c')]))
    await dir.open('/x')
    S.dispatchSel({ t: 'all' })
    fsList.mockResolvedValue(ok([obj('a'), obj('c')]))
    await dir.open('/x', { refresh: true })
    expect(names()).toEqual(['a', 'c'])
    fsList.mockResolvedValue(ok([obj('a'), obj('z')]))
    await dir.open('/y')
    expect(S.sel()).toEqual({ selected: new Set(), anchor: null, cursor: null })
  })

  it('selects the folder we came from after going up', async () => {
    fsList.mockResolvedValue(ok([obj('a', true), obj('b', true)]))
    S.selectOnOpen('/p', 'b')
    await dir.open('/p')
    expect(names()).toEqual(['b'])
    expect(S.sel().cursor).toBe('b')
  })

  it('keeps the selection through a silent reload, drops deleted names and moves the cursor to a neighbour', async () => {
    fsList.mockResolvedValue(ok([obj('a'), obj('b'), obj('c'), obj('d')]))
    await dir.open('/x')
    S.dispatchSel({ t: 'click', name: 'b' })
    S.dispatchSel({ t: 'toggle', name: 'd' })
    fsList.mockResolvedValue(ok([obj('a'), obj('c'), obj('d')]))
    await dir.open('/x', { refresh: true, silent: true })
    expect(dir.state().kind).toBe('ready')
    expect(names()).toEqual(['d'])
    expect(S.sel().cursor).toBe('d')
    S.dispatchSel({ t: 'click', name: 'c' })
    fsList.mockResolvedValue(ok([obj('a'), obj('d')]))
    await dir.open('/x', { refresh: true, silent: true })
    expect(names()).toEqual([])
    expect(S.sel().cursor).toBe('d')
  })
})

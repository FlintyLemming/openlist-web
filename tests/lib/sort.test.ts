import { describe, expect, it } from 'vitest'
import type { Obj } from '~/api/types'
import { nextSort, sortObjs } from '~/lib/sort'

const mk = (name: string, is_dir: boolean, size = 0, modified = ''): Obj =>
  ({ name, size, is_dir, modified, created: '', sign: '', thumb: '', type: 0 })
const f = (name: string, size = 0, modified = '') => mk(name, false, size, modified)
const d = (name: string) => mk(name, true)
const l = (o: Obj) => (o.is_dir ? 'dir' : 'file')
const names = (xs: Obj[]) => xs.map(x => x.name)

describe('sort', () => {
  it('sorts by name naturally with folders first', () => {
    expect(names(sortObjs([f('a10'), f('a2'), f('A1'), d('zdir')], { key: 'name', dir: 'asc' }, 'zh-CN', l))).toEqual(['zdir', 'A1', 'a2', 'a10'])
  })
  it('keeps folders first when descending', () => {
    expect(names(sortObjs([f('a', 10), f('b', 30), d('c')], { key: 'size', dir: 'desc' }, 'en', l))).toEqual(['c', 'b', 'a'])
  })
  it('sorts by modified', () => {
    expect(names(sortObjs([f('a', 0, '2024-01-02T00:00:00Z'), f('b', 0, '2024-01-01T00:00:00Z')], { key: 'modified', dir: 'asc' }, 'en', l))).toEqual(['b', 'a'])
  })
  it('keeps backend order without a key', () => {
    expect(names(sortObjs([f('b'), d('a')], { key: null, dir: 'asc' }, 'en', l))).toEqual(['b', 'a'])
  })
  it('does not mutate input', () => {
    const xs = [f('b'), f('a')]
    sortObjs(xs, { key: 'name', dir: 'asc' }, 'en', l)
    expect(names(xs)).toEqual(['b', 'a'])
  })
  it('nextSort cycles', () => {
    expect(nextSort({ key: 'name', dir: 'asc' }, 'name')).toEqual({ key: 'name', dir: 'desc' })
    expect(nextSort({ key: 'name', dir: 'desc' }, 'name')).toEqual({ key: null, dir: 'asc' })
    expect(nextSort({ key: 'name', dir: 'asc' }, 'size')).toEqual({ key: 'size', dir: 'asc' })
    expect(nextSort({ key: null, dir: 'asc' }, 'name')).toEqual({ key: 'name', dir: 'asc' })
  })
})

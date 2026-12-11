import { describe, expect, it } from 'vitest'
import type { Obj } from '~/api/types'
import { nextSort, sortObjs } from '~/lib/sort'

const mk = (name: string, is_dir: boolean, size = 0, modified = '', created = ''): Obj =>
  ({ name, size, is_dir, modified, created, sign: '', thumb: '', type: 0 })
const f = (name: string, size = 0, modified = '', created = '') => mk(name, false, size, modified, created)
const d = (name: string, size = 0, modified = '', created = '') => mk(name, true, size, modified, created)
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
    expect(names(sortObjs([f('b'), d('a')], { key: null, dir: 'asc' }, 'en', l, true))).toEqual(['b', 'a'])
  })
  it('does not mutate input', () => {
    const xs = [f('b'), f('a')]
    sortObjs(xs, { key: 'name', dir: 'asc' }, 'en', l)
    expect(names(xs)).toEqual(['b', 'a'])
  })
  it('mixes folders and files by name in asc and desc when mixFolders is true', () => {
    const xs = [f('a10'), d('a2'), f('A1'), d('zdir')]
    expect(names(sortObjs(xs, { key: 'name', dir: 'asc' }, 'zh-CN', l, false))).toEqual(['a2', 'zdir', 'A1', 'a10'])
    expect(names(sortObjs(xs, { key: 'name', dir: 'asc' }, 'zh-CN', l, true))).toEqual(['A1', 'a2', 'a10', 'zdir'])
    expect(names(sortObjs(xs, { key: 'name', dir: 'desc' }, 'zh-CN', l, true))).toEqual(['zdir', 'a10', 'a2', 'A1'])
  })
  it('mixes folders and files by size in asc and desc when mixFolders is true', () => {
    const xs = [f('small', 10), d('dir-mid', 20), f('big', 30), d('dir-zero', 0)]
    expect(names(sortObjs(xs, { key: 'size', dir: 'asc' }, 'en', l, false))).toEqual(['dir-zero', 'dir-mid', 'small', 'big'])
    expect(names(sortObjs(xs, { key: 'size', dir: 'asc' }, 'en', l, true))).toEqual(['dir-zero', 'small', 'dir-mid', 'big'])
    expect(names(sortObjs(xs, { key: 'size', dir: 'desc' }, 'en', l, true))).toEqual(['big', 'dir-mid', 'small', 'dir-zero'])
  })
  it('mixes folders and files by type label in asc and desc when mixFolders is true', () => {
    const labelOf = (o: Obj) => (o.is_dir ? 'Folder' : o.name.endsWith('.apk') ? 'APK File' : 'ZIP Archive')
    const xs = [f('x.zip'), d('docs'), f('app.apk')]
    expect(names(sortObjs(xs, { key: 'type', dir: 'asc' }, 'en', labelOf, false))).toEqual(['docs', 'app.apk', 'x.zip'])
    expect(names(sortObjs(xs, { key: 'type', dir: 'asc' }, 'en', labelOf, true))).toEqual(['app.apk', 'docs', 'x.zip'])
    expect(names(sortObjs(xs, { key: 'type', dir: 'desc' }, 'en', labelOf, true))).toEqual(['x.zip', 'docs', 'app.apk'])
  })
  it('mixes folders and files by modified and created timestamps in asc and desc when mixFolders is true', () => {
    const xs = [
      f('old-file', 0, '2024-01-01T00:00:00Z', '2024-03-01T00:00:00Z'),
      d('mid-dir', 0, '2024-01-02T00:00:00Z', '2024-02-01T00:00:00Z'),
      f('new-file', 0, '2024-01-03T00:00:00Z', '2024-01-01T00:00:00Z'),
    ]
    expect(names(sortObjs(xs, { key: 'modified', dir: 'asc' }, 'en', l, false))).toEqual(['mid-dir', 'old-file', 'new-file'])
    expect(names(sortObjs(xs, { key: 'modified', dir: 'asc' }, 'en', l, true))).toEqual(['old-file', 'mid-dir', 'new-file'])
    expect(names(sortObjs(xs, { key: 'modified', dir: 'desc' }, 'en', l, true))).toEqual(['new-file', 'mid-dir', 'old-file'])
    expect(names(sortObjs(xs, { key: 'created', dir: 'asc' }, 'en', l, false))).toEqual(['mid-dir', 'new-file', 'old-file'])
    expect(names(sortObjs(xs, { key: 'created', dir: 'asc' }, 'en', l, true))).toEqual(['new-file', 'mid-dir', 'old-file'])
    expect(names(sortObjs(xs, { key: 'created', dir: 'desc' }, 'en', l, true))).toEqual(['old-file', 'mid-dir', 'new-file'])
  })
  it('nextSort cycles', () => {
    expect(nextSort({ key: 'name', dir: 'asc' }, 'name')).toEqual({ key: 'name', dir: 'desc' })
    expect(nextSort({ key: 'name', dir: 'desc' }, 'name')).toEqual({ key: null, dir: 'asc' })
    expect(nextSort({ key: 'name', dir: 'asc' }, 'size')).toEqual({ key: 'size', dir: 'asc' })
    expect(nextSort({ key: null, dir: 'asc' }, 'name')).toEqual({ key: 'name', dir: 'asc' })
  })
})

import { describe, expect, it } from 'vitest'
import { basename, decodePath, dirname, encodePath, extname, isAncestor, joinPath, normalizePath } from '~/lib/path'

describe('path', () => {
  it('encodes and decodes', () => {
    expect(encodePath('/本地/a b#c?.mkv')).toBe('/%E6%9C%AC%E5%9C%B0/a%20b%23c%3F.mkv')
    expect(decodePath('/a/100%')).toBe('/a/100%')
  })
  it('roundtrips awkward names', () => {
    for (const n of ['a b#c?d%e+f&g.txt', ' lead and trail ', 'emoji 🎬.txt', '中文 名.md', '%E4%B8%AD'])
      expect(decodePath(encodePath('/x/' + n))).toBe('/x/' + n)
  })
  it('normalizes and joins', () => {
    expect(normalizePath('a//b/')).toBe('/a/b')
    expect(normalizePath('')).toBe('/')
    expect(joinPath('/a/', '/b', 'c')).toBe('/a/b/c')
    expect(joinPath('/', '')).toBe('/')
  })
  it('dirname / basename / extname', () => {
    expect(dirname('/a/b.mkv')).toBe('/a')
    expect(dirname('/a')).toBe('/')
    expect(dirname('/')).toBe('/')
    expect(basename('/a/b.mkv')).toBe('b.mkv')
    expect(extname('x.TAR.GZ')).toBe('gz')
    expect(extname('.bashrc')).toBe('')
    expect(extname('Makefile')).toBe('')
  })
  it('isAncestor', () => {
    expect(isAncestor('/a', '/a/b')).toBe(true)
    expect(isAncestor('/a', '/ab')).toBe(false)
    expect(isAncestor('/', '/x')).toBe(true)
    expect(isAncestor('/a', '/a')).toBe(false)
  })
})

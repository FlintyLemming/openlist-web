import { describe, expect, it } from 'vitest'
import { isValidName, previewRename, type RenameRule } from '~/lib/rename'

const r = (names: string[], rule: RenameRule, existing = names) => previewRename(names, rule, existing).map((p) => p.to)

describe('previewRename', () => {
  it('replaces text, optionally as a regex with capture groups', () => {
    expect(r(['S1E1.mkv'], { kind: 'replace', find: 'S(\\d)E', replace: 'S0$1E', regex: true, caseSensitive: true })).toEqual(['S01E1.mkv'])
    expect(r(['a.b.txt'], { kind: 'replace', find: '.', replace: '_', regex: false, caseSensitive: true })).toEqual(['a_b_txt'])
    expect(r(['A.txt'], { kind: 'replace', find: 'a', replace: 'x', regex: false, caseSensitive: false })).toEqual(['x.txt'])
    expect(r(['a$1.txt'], { kind: 'replace', find: 'a', replace: '$&$&', regex: false, caseSensitive: true })).toEqual(['$&$&$1.txt'])
  })

  it('leaves names alone for an empty or invalid pattern', () => {
    expect(r(['a.txt'], { kind: 'replace', find: '', replace: 'x', regex: false, caseSensitive: true })).toEqual(['a.txt'])
    expect(r(['a.txt'], { kind: 'replace', find: '(', replace: 'x', regex: true, caseSensitive: true })).toEqual(['a.txt'])
  })

  it('puts the suffix before the extension', () => {
    expect(r(['a.mkv', 'b'], { kind: 'affix', prefix: '[x]', suffix: '_v2' })).toEqual(['[x]a_v2.mkv', '[x]b_v2'])
    expect(r(['.bashrc'], { kind: 'affix', prefix: '', suffix: '2' })).toEqual(['.bashrc2'])
  })

  it('numbers by template', () => {
    expect(r(['x.mkv', 'y.mkv'], { kind: 'sequence', template: 'S01E{n:2}{ext}', start: 1, step: 1 })).toEqual(['S01E01.mkv', 'S01E02.mkv'])
    expect(r(['x.mkv'], { kind: 'sequence', template: '{name}-{n}', start: 7, step: 1 })).toEqual(['x-7'])
    expect(r(['a', 'b', 'c'], { kind: 'sequence', template: '{n:3}', start: 10, step: 5 })).toEqual(['010', '015', '020'])
  })

  it('flags clashes with files that stay and unchanged rows', () => {
    const p = previewRename(['a.txt', 'b.txt'], { kind: 'replace', find: 'a', replace: 'b', regex: false, caseSensitive: true }, ['a.txt', 'b.txt'])
    expect(p[0]).toMatchObject({ to: 'b.txt', conflict: true })
    expect(p[1]).toMatchObject({ unchanged: true, conflict: false })
  })

  it('does not flag a name freed by the same batch, but flags an untouched sibling', () => {
    const rule: RenameRule = { kind: 'replace', find: '1', replace: '2', regex: false, caseSensitive: true }
    expect(previewRename(['1', '2'], rule, ['1', '2', '3']).map((x) => x.conflict)).toEqual([true, false])
    expect(previewRename(['1'], rule, ['1', '2'])[0]!.conflict).toBe(true)
    expect(previewRename(['1'], rule, ['1'])[0]!.conflict).toBe(false)
  })

  it('flags duplicate new names and invalid names', () => {
    expect(previewRename(['a', 'b'], { kind: 'sequence', template: 'same', start: 1, step: 1 }, ['a', 'b']).every((x) => x.conflict)).toBe(true)
    expect(previewRename(['a'], { kind: 'replace', find: 'a', replace: 'x/y', regex: false, caseSensitive: true }, ['a'])[0]!.conflict).toBe(true)
    expect(previewRename(['a'], { kind: 'replace', find: 'a', replace: '', regex: false, caseSensitive: true }, ['a'])[0]!.conflict).toBe(true)
  })
})

describe('isValidName', () => {
  it('rejects empty names, slashes and dot names', () => {
    for (const n of ['', ' ', '.', '..', 'a/b', 'a\\b']) expect(isValidName(n)).toBe(false)
    for (const n of ['a', 'a b.txt', '.hidden', '特殊#?%']) expect(isValidName(n)).toBe(true)
  })
})

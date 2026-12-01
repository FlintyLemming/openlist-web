import { describe, expect, it } from 'vitest'
import { caseOnly, isValidName, orderRenames, previewRename, tempName, type RenameRule } from '~/lib/rename'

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

describe('rename chains and cycles (the backend renames over an existing name without asking)', () => {
  const seq = (start: number): RenameRule => ({ kind: 'sequence', template: '{n}{ext}', start, step: 1 })

  it('accepts a shift chain (1,2,3 → 2,3,4) and runs it from the end', () => {
    const p = previewRename(['1.txt', '2.txt', '3.txt'], seq(2), ['1.txt', '2.txt', '3.txt'])
    expect(p.map((x) => [x.to, x.conflict])).toEqual([['2.txt', false], ['3.txt', false], ['4.txt', false]])
    const pairs = p.map((x) => ({ from: x.from, to: x.to }))
    expect(orderRenames(pairs)).toEqual([
      { from: '3.txt', to: '4.txt' },
      { from: '2.txt', to: '3.txt' },
      { from: '1.txt', to: '2.txt' },
    ])
  })

  it('flags names that swap places (a cycle), and nothing else', () => {
    // Descending sort: 2.txt is first, so it becomes 1.txt while 1.txt becomes 2.txt.
    const swap = previewRename(['2.txt', '1.txt', 'x.txt'], seq(1), ['1.txt', '2.txt', 'x.txt'])
    expect(swap.map((x) => [x.to, x.conflict, x.cycle])).toEqual([['1.txt', true, true], ['2.txt', true, true], ['3.txt', false, false]])
    const ring = previewRename(['a', 'b', 'c'], { kind: 'replace', find: '^(a|b|c)$', replace: '$1', regex: true, caseSensitive: true }, ['a', 'b', 'c'])
    expect(ring.every((x) => x.unchanged && !x.conflict)).toBe(true)
    expect(orderRenames([{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'a' }])).toBeNull()
  })

  it('orders independent pairs and long chains without recursion', () => {
    expect(orderRenames([{ from: 'x', to: 'y' }, { from: 'p', to: 'x' }])).toEqual([{ from: 'x', to: 'y' }, { from: 'p', to: 'x' }])
    const n = 20000
    const long = Array.from({ length: n }, (_, i) => ({ from: `f${i}`, to: `f${i + 1}` }))
    const out = orderRenames(long)!
    expect(out[0]).toEqual({ from: `f${n - 1}`, to: `f${n}` })
    expect(out[n - 1]).toEqual({ from: 'f0', to: 'f1' })
  })

  it('flags a new name that only the full listing knows (a page not loaded yet)', () => {
    expect(previewRename(['1.txt'], seq(5), ['1.txt', '5.txt'])[0]).toMatchObject({ to: '5.txt', conflict: true })
  })
})

describe('a change of letter case only (storage that ignores case sees the same file)', () => {
  it('caseOnly tells it from any other rename', () => {
    expect(caseOnly('IMG_1.JPG', 'IMG_1.jpg')).toBe(true)
    expect(caseOnly('Photos', 'photos')).toBe(true)
    expect(caseOnly('a.txt', 'a.txt')).toBe(false)
    expect(caseOnly('a.txt', 'b.txt')).toBe(false)
  })

  it('tempName keeps the extension and avoids every taken name, ignoring case', () => {
    const tags = ['aaaaaa', 'bbbbbb']
    const tag = () => tags.shift()!
    expect(tempName('IMG_1.JPG', ['IMG_1.JPG', 'img_1.OLW-TMP-AAAAAA.jpg'], tag)).toBe('IMG_1.olw-tmp-bbbbbb.JPG')
    expect(tempName('Photos', [], () => 'cccccc')).toBe('Photos.olw-tmp-cccccc')
    expect(tempName('IMG_1.JPG', [])).toMatch(/^IMG_1\.olw-tmp-[0-9a-z]{6}\.JPG$/)
  })

  it('tempName stays within the 255-byte file-name limit, cutting the base on a character boundary', () => {
    const bytes = (s: string) => new TextEncoder().encode(s).length
    const cjk = tempName('图'.repeat(82) + '.JPG', [], () => 'dddddd') // a 250-byte name
    expect(bytes(cjk)).toBeLessThanOrEqual(255)
    expect(cjk.endsWith('.olw-tmp-dddddd.JPG')).toBe(true)
    expect([...cjk.replace('.olw-tmp-dddddd.JPG', '')].every((c) => c === '图')).toBe(true)
    expect(bytes(tempName('a'.repeat(251) + '.JPG', [], () => 'eeeeee'))).toBeLessThanOrEqual(255)
    const emoji = tempName('😀'.repeat(62) + '.png', [], () => 'ffffff') // surrogate pairs are never split
    expect(bytes(emoji)).toBeLessThanOrEqual(255)
    expect([...emoji.replace('.olw-tmp-ffffff.png', '')].every((c) => c === '😀')).toBe(true)
    const longExt = tempName('a.' + 'x'.repeat(250), [], () => 'gggggg') // an extension too long to keep is left off
    expect(bytes(longExt)).toBeLessThanOrEqual(255)
    expect(longExt).toBe('a.olw-tmp-gggggg')
    expect(tempName('IMG_1.JPG', [], () => 'hhhhhh')).toBe('IMG_1.olw-tmp-hhhhhh.JPG') // short names are untouched
  })
})

import { describe, expect, it } from 'vitest'
import { createTypeahead, findByPrefix } from '~/lib/typeahead'

describe('createTypeahead', () => {
  it('joins keys typed within the timeout into one word', () => {
    let now = 0
    const ta = createTypeahead(500, () => now)
    expect(ta('s')).toBe('s')
    now = 100
    expect(ta('h')).toBe('sh')
    now = 700
    expect(ta('x')).toBe('x')
  })
})

describe('findByPrefix', () => {
  it('finds the next name after `from` with the prefix, ignoring case and wrapping around', () => {
    expect(findByPrefix(['Apple', 'banana', 'Bob'], 'b', 'banana')).toBe('Bob')
    expect(findByPrefix(['Apple', 'banana', 'Bob'], 'b', 'Bob')).toBe('banana')
    expect(findByPrefix(['Apple', 'banana', 'Bob'], 'b', null)).toBe('banana')
    expect(findByPrefix(['Apple'], 'z', null)).toBeNull()
    expect(findByPrefix(['某剧.S01E01.mp4', 'poster.jpg'], '某剧', null)).toBe('某剧.S01E01.mp4')
  })

  it('compares digit runs by value, so file-12 finds file-0012.txt', () => {
    const order = Array.from({ length: 3000 }, (_, i) => `file-${String(i + 1).padStart(4, '0')}.txt`)
    expect(findByPrefix(order, 'file-12', null)).toBe('file-0012.txt')
    expect(findByPrefix(order, 'file-0', null)).toBe('file-0001.txt')
    expect(findByPrefix(order, 'file-120', null)).toBe('file-0120.txt')
    expect(findByPrefix(order, 'file-1200', null)).toBe('file-1200.txt')
    expect(findByPrefix(order, 'file-12.', null)).toBe('file-0012.txt')
    expect(findByPrefix(['S1E05.mkv'], 's01e', null)).toBe('S1E05.mkv')
    expect(findByPrefix(['file-name-1.txt'], 'file-1', null)).toBeNull()
  })
})

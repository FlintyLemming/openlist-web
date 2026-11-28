import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readJSON, writeJSON } from '~/lib/storage'

describe('storage', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())
  it('roundtrips', () => {
    writeJSON('olw.k', { a: 1 })
    expect(readJSON('olw.k', null)).toEqual({ a: 1 })
  })
  it('falls back on missing or bad data', () => {
    expect(readJSON('olw.none', 5)).toBe(5)
    localStorage.setItem('olw.bad', '{')
    expect(readJSON('olw.bad', 'x')).toBe('x')
  })
  it('swallows write failures', () => {
    const broken = { setItem() { throw new Error('quota') } } as unknown as Storage
    expect(() => writeJSON('olw.k', 1, broken)).not.toThrow()
  })
  it('returns the fallback when getItem throws', () => {
    const broken = { getItem() { throw new Error('denied') } } as unknown as Storage
    expect(readJSON('olw.k', 'fb', broken)).toBe('fb')
  })
  it('stays safe when the localStorage global throws', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    expect(readJSON('olw.k', 'fb')).toBe('fb')
    expect(() => writeJSON('olw.k', 1)).not.toThrow()
  })
})

import { beforeEach, describe, expect, it } from 'vitest'
import { readJSON, writeJSON } from '~/lib/storage'

describe('storage', () => {
  beforeEach(() => localStorage.clear())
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
})

import { describe, expect, it } from 'vitest'
import { createResumeStore } from '~/lib/resume'

function memoryStorage(): Storage {
  const m = new Map<string, string>()
  return {
    get length() { return m.size },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
  }
}

describe('resume store', () => {
  it('remembers positions between 10 s and 95 % only', () => {
    const st = createResumeStore(memoryStorage(), 'k', 3)
    st.set('/a', 5, 100); expect(st.get('/a')).toBeNull()
    st.set('/a', 50, 100); expect(st.get('/a')).toBe(50)
    st.set('/a', 96, 100); expect(st.get('/a')).toBeNull()
  })
  it('a position under 10 s or past 95 % removes the record', () => {
    const st = createResumeStore(memoryStorage())
    st.set('/a', 50, 100)
    st.set('/a', 3, 100)
    expect(st.get('/a')).toBeNull()
    st.set('/a', 50, 100)
    st.set('/a', 95, 100)
    expect(st.get('/a')).toBe(95)
    st.set('/a', 95.5, 100)
    expect(st.get('/a')).toBeNull()
  })
  it('keeps the newest 200 by default, the oldest go first', () => {
    const st = createResumeStore(memoryStorage())
    for (let i = 0; i < 205; i++) st.set(`/f${i}`, 20, 100)
    expect(st.get('/f0')).toBeNull()
    expect(st.get('/f4')).toBeNull()
    expect(st.get('/f5')).toBe(20)
    expect(st.get('/f204')).toBe(20)
  })
  it('evicts the oldest; setting a path again makes it the newest', () => {
    const st = createResumeStore(memoryStorage(), 'k', 3)
    st.set('/a', 20, 100); st.set('/b', 20, 100); st.set('/c', 20, 100)
    st.set('/a', 30, 100)
    st.set('/d', 20, 100)
    expect(st.get('/b')).toBeNull()
    expect(st.get('/a')).toBe(30)
    expect(st.get('/d')).toBe(20)
    st.set('/b', 20, 100); st.set('/c', 20, 100); st.set('/d', 20, 100); st.set('/e', 20, 100)
    expect(st.get('/b')).toBeNull(); expect(st.get('/e')).toBe(20)
  })
  it('stores under the olw. key by default and survives a second store on the same storage', () => {
    const s = memoryStorage()
    createResumeStore(s).set('/a', 50, 100)
    expect(s.getItem('olw.resume')).toBeTruthy()
    expect(createResumeStore(s).get('/a')).toBe(50)
  })
  it('ignores a duration it cannot judge, bad stored data and a storage that throws', () => {
    const s = memoryStorage()
    const st = createResumeStore(s)
    st.set('/a', 50, NaN); st.set('/a', 50, Infinity); st.set('/a', 50, 0)
    expect(st.get('/a')).toBeNull()
    s.setItem('olw.resume', '{"not":"a list"}')
    expect(st.get('/a')).toBeNull()
    expect(() => st.set('/a', 50, 100)).not.toThrow()
    expect(st.get('/a')).toBe(50)
    const broken = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') } } as unknown as Storage
    const b = createResumeStore(broken)
    expect(() => b.set('/a', 50, 100)).not.toThrow()
    expect(b.get('/a')).toBeNull()
  })
})

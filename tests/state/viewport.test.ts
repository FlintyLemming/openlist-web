import { afterEach, describe, expect, it } from 'vitest'
import { initViewport, narrow, NARROW_QUERY } from '~/state/viewport'
import { fakeMatchMedia } from '../viewport'

afterEach(() => initViewport(undefined))

describe('viewport', () => {
  it('is wide without matchMedia (jsdom), so every other test stays on the desktop layout', () => {
    initViewport(undefined)
    expect(narrow()).toBe(false)
    expect(NARROW_QUERY).toBe('(max-width: 767.98px)')
  })

  it('reads the query once and follows its changes', () => {
    const mm = fakeMatchMedia(true)
    initViewport(mm.fn)
    expect(mm.queries).toEqual(['(max-width: 767.98px)'])
    expect(narrow()).toBe(true)
    mm.set(false)
    expect(narrow()).toBe(false)
    mm.set(true)
    expect(narrow()).toBe(true)
  })

  it('a second init drops the first listener', () => {
    const a = fakeMatchMedia(true)
    initViewport(a.fn)
    const b = fakeMatchMedia(false)
    initViewport(b.fn)
    expect(narrow()).toBe(false)
    expect(a.listeners()).toBe(0)
    a.set(true)
    expect(narrow()).toBe(false)
    b.set(true)
    expect(narrow()).toBe(true)
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import { initViewport, narrow, NARROW_QUERY, trackAppHeight } from '~/state/viewport'
import { appSheets } from '../styles/sheets'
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

describe('trackAppHeight (browsers without dvh)', () => {
  const fakeWin = (dvh: boolean, h: number) => {
    const t = new EventTarget()
    const w = {
      CSS: { supports: vi.fn(() => dvh) },
      innerHeight: h,
      document,
      addEventListener: t.addEventListener.bind(t),
      removeEventListener: t.removeEventListener.bind(t),
      fire: (type: string) => t.dispatchEvent(new Event(type)),
    }
    return w
  }
  const appH = () => document.documentElement.style.getPropertyValue('--app-h')

  it('gives --app-h the height actually visible, and follows it as the browser’s bars come and go', () => {
    const w = fakeWin(false, 600)
    const undo = trackAppHeight(w as unknown as Window & typeof globalThis)
    expect(w.CSS.supports).toHaveBeenCalledWith('height', '100dvh')
    expect(appH()).toBe('600px')
    w.innerHeight = 656
    w.fire('resize')
    expect(appH()).toBe('656px')
    undo()
    expect(appH()).toBe('')
    w.innerHeight = 500
    w.fire('resize')
    expect(appH()).toBe('')
  })

  it('does nothing where dvh works', () => {
    trackAppHeight(fakeWin(true, 600) as unknown as Window & typeof globalThis)
    expect(appH()).toBe('')
  })

  it('every dvh height in the sheets has the --app-h fallback right before it', () => {
    const css = appSheets().join('\n')
    const decls = [...css.matchAll(/([\w-]+):\s*([^;{}]*dvh[^;{}]*);/g)]
    expect(decls.length).toBeGreaterThan(0)
    for (const d of decls) {
      const before = css.slice(0, d.index).trimEnd()
      const prev = before.slice(before.lastIndexOf('\n') + 1).trim()
      expect(prev, d[0]).toMatch(new RegExp(`^${d[1]}:.*var\\(--app-h, 100vh\\)`))
    }
  })
})

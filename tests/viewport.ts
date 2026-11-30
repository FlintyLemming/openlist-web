import { initViewport } from '~/state/viewport'

/** A `matchMedia` stand-in whose answer the test flips with `set`, firing `change` like a resized window. */
export function fakeMatchMedia(matches: boolean) {
  const queries: string[] = []
  const handlers = new Set<(e: MediaQueryListEvent) => void>()
  const list = {
    get matches() {
      return matches
    },
    addEventListener: (_: string, h: (e: MediaQueryListEvent) => void) => handlers.add(h),
    removeEventListener: (_: string, h: (e: MediaQueryListEvent) => void) => handlers.delete(h),
  }
  return {
    fn: (q: string) => {
      queries.push(q)
      return list as unknown as MediaQueryList
    },
    queries,
    listeners: () => handlers.size,
    set(v: boolean) {
      matches = v
      for (const h of [...handlers]) h({ matches: v } as MediaQueryListEvent)
    },
  }
}

/** Puts the app on the narrow (phone) layout; returns the control to widen it again. Reset with `initViewport(undefined)`. */
export function useNarrow(on = true) {
  const mm = fakeMatchMedia(on)
  initViewport(mm.fn)
  return mm
}

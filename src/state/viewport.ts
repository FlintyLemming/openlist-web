import { createSignal } from 'solid-js'

/**
 * Narrow screens (spec §15: below 768px). Must equal the `@media` query in mobile.css (a test pins the two together).
 * The range form leaves no gap at fractional widths (767.33px on a zoomed or high-density screen), as `max-width: 767px` would.
 */
export const NARROW_QUERY = '(width < 768px)'

const [narrow, setNarrow] = createSignal(false)
/** The phone layout is on: the parts whose structure differs (drawer, toolbar, columns, address) switch on this. */
export { narrow }

let stop: (() => void) | null = null

/** Follows the window width. Without `matchMedia` (jsdom) the wide layout stays. `mm` is for tests; calling again replaces. */
export function initViewport(mm: ((q: string) => MediaQueryList) | undefined = globalThis.matchMedia?.bind(globalThis)): void {
  stop?.()
  stop = null
  if (!mm) return void setNarrow(false)
  const m = mm(NARROW_QUERY)
  setNarrow(m.matches)
  const on = (e: MediaQueryListEvent) => setNarrow(e.matches)
  m.addEventListener('change', on)
  stop = () => m.removeEventListener('change', on)
}

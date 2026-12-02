import { createSwipeTracker, type SwipeDir, type SwipePoint } from '~/lib/swipe'
import { inField } from './keys'

/** The safe band at top and bottom of a video's native controls (seek bar, overlay buttons). */
export const MEDIA_BAR_PX = 80

/** True when an element between `target` and `stage` scrolls sideways (a wide table or code block in a document). */
function scrollsAcross(target: Element, stage: Element): boolean {
  for (let el: Element | null = target; el && el !== stage; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true
  }
  return false
}

/**
 * A field that keeps its touches: anything editable. A read-only text is a document like any other, unless part of it
 * is selected (the selection's handles are being dragged; a browser may not report it in `document.getSelection()`).
 */
function keepsTouch(target: Element): boolean {
  const area = target.closest('textarea')
  if (area?.readOnly) return area.selectionStart !== area.selectionEnd
  return inField(target)
}

/**
 * Touches that belong to something else and never switch files: text being edited, an image zoomed in far enough to
 * pan, the audio player, a video's control bar, anything that scrolls sideways (only the touches that start inside it:
 * a wide table in a document is its own scroller). Frames never pass their touches up at all.
 */
export function noSwipe(target: Element, at: { clientY: number }, stage: Element): boolean {
  if (keepsTouch(target) || target.closest('.vw-img.grab, audio')) return true
  const video = target.closest('video')
  if (video) {
    const r = video.getBoundingClientRect()
    if (at.clientY < r.top + MEDIA_BAR_PX || at.clientY > r.bottom - MEDIA_BAR_PX) return true
  }
  return scrollsAcross(target, stage)
}

/** The page itself is pinch-zoomed: one finger pans it. */
const pageZoomed = () => (window.visualViewport?.scale ?? 1) > 1.01
/** A video in native fullscreen (Android Chrome or iOS Safari) still passes its touches up here. */
const fullscreen = (target?: EventTarget | null) => {
  if (document.fullscreenElement) return true
  const el = target instanceof Element ? target.closest('video') : null
  const v = (el ?? document.querySelector('.vw video')) as (HTMLVideoElement & { webkitDisplayingFullscreen?: boolean }) | null
  return !!v?.webkitDisplayingFullscreen
}

/**
 * Left and right swipes on `el` (spec §15: hand-written touch handling, 60px). Passive Touch Events: scrolling, pinching
 * and the native controls are left alone, and a mouse never fires them.
 */
export function attachSwipe(el: HTMLElement, onSwipe: (d: SwipeDir) => void): () => void {
  const tr = createSwipeTracker()
  const point = (e: TouchEvent): SwipePoint | null => {
    const t = e.changedTouches[0]
    return t ? { x: t.clientX, y: t.clientY, t: e.timeStamp } : null
  }
  const start = (e: TouchEvent) => {
    const p = point(e)
    if (p) tr.start(p, e.touches.length, pageZoomed() || fullscreen(e.target) || noSwipe(e.target as Element, { clientY: p.y }, el))
  }
  const end = (e: TouchEvent) => {
    const p = point(e)
    const d = p && tr.end(p, e.touches.length)
    // Dragging the handles of a text selection is not a swipe either.
    if (d && document.getSelection()?.isCollapsed !== false) onSwipe(d)
  }
  const cancel = () => tr.cancel()
  const opts = { passive: true }
  el.addEventListener('touchstart', start, opts)
  el.addEventListener('touchend', end, opts)
  el.addEventListener('touchcancel', cancel, opts)
  return () => {
    el.removeEventListener('touchstart', start)
    el.removeEventListener('touchend', end)
    el.removeEventListener('touchcancel', cancel)
  }
}

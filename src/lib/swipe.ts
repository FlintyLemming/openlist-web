/** A touch position and its time (ms; `Event.timeStamp` works). */
export type SwipePoint = { x: number; y: number; t: number }
export type SwipeDir = 'left' | 'right'

/** Slower than this is a drag, not a swipe. */
export const SWIPE_MAX_MS = 600
/** How much more across than down a swipe must be. */
export const SWIPE_RATIO = 1.5

/**
 * The direction the finger went (spec §15: hand-written touch handling, 60px threshold): at least `threshold` px across,
 * more than 1.5× as far across as down, within 600 ms. Anything else is a scroll, a tap or a drag: null.
 */
export function swipeDirection(start: SwipePoint, end: SwipePoint, threshold = 60): SwipeDir | null {
  const dx = end.x - start.x
  const dy = end.y - start.y
  if (end.t - start.t > SWIPE_MAX_MS || Math.abs(dx) < threshold || Math.abs(dx) <= SWIPE_RATIO * Math.abs(dy)) return null
  return dx < 0 ? 'left' : 'right'
}

export interface SwipeTracker {
  /** A finger went down; `fingers` is how many are down now. `blocked`: this touch belongs to something else. */
  start(p: SwipePoint, fingers: number, blocked?: boolean): void
  /** A finger lifted; `fingersLeft` are still down. The swipe, once the last one lifts. */
  end(p: SwipePoint, fingersLeft: number): SwipeDir | null
  cancel(): void
}

/** Follows one gesture from touchstart to the last touchend: one finger only (a pinch is never a swipe). */
export function createSwipeTracker(threshold = 60): SwipeTracker {
  let from: SwipePoint | null = null
  let multi = false
  return {
    start(p, fingers, blocked = false) {
      // The first finger always starts afresh, even if the last gesture ended somewhere it was not seen.
      if (fingers <= 1) {
        from = p
        multi = blocked
      } else {
        from = null
        multi = true
      }
    },
    end(p, fingersLeft) {
      if (fingersLeft > 0) return null
      const d = !multi && from ? swipeDirection(from, p, threshold) : null
      from = null
      multi = false
      return d
    },
    cancel() {
      from = null
      multi = false
    },
  }
}

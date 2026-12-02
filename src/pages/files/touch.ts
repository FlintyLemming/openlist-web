import { createSignal, onCleanup } from 'solid-js'
import { createLongPress } from '~/lib/longpress'
import { narrow } from '~/state/viewport'

/**
 * Touch multi-select mode (spec §8.4: 长按进入多选模式): check boxes stay visible and taps toggle instead of opening. It
 * lives at module level so switching between list and grid keeps it; it ends when the selection empties.
 */
export const [touchSelecting, setTouchSelecting] = createSignal(false)

/** Last seen pointerType from pointerdown; used as fallback when contextmenu omits pointerType (iOS/Firefox/WeChat). */
let lastPointer: string | null = null
export function recordPointer(e: PointerEvent): void {
  if (e.pointerType) lastPointer = e.pointerType
}
export const isCoarsePointer = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
/** Touch always uses touch rules; pen follows touch rules on narrow or coarse-pointer screens. */
export const isTouchPointer = (p: string | null | undefined): boolean =>
  p === 'touch' || (p === 'pen' && (narrow() || isCoarsePointer()))
/** Whether a contextmenu event originated from touch (handles browsers where e.pointerType is empty). */
export function isTouchContextMenu(e: MouseEvent): boolean {
  const p = (e as PointerEvent).pointerType
  if (p) return isTouchPointer(p)
  if (lastPointer) return isTouchPointer(lastPointer)
  return isCoarsePointer()
}

/**
 * Long-press tracking for the items of one list view: `start` on a touch press of an item; `onLong(name)` runs after
 * 500 ms held still. A move past the slop, a scroll, a second finger or a cancelled pointer drops the press.
 */
export function createTouchPress(onLong: (name: string) => void) {
  let swallow = false
  const lp = createLongPress((name) => {
    swallow = true
    onLong(name)
  })
  const move = (e: PointerEvent) => lp.move(e.pointerId, e.clientX, e.clientY)
  const up = (e: PointerEvent) => {
    lp.up(e.pointerId)
    if (!lp.active) unwatch()
  }
  const drop = () => {
    lp.end()
    unwatch()
  }
  // Registered while the item's own pointerdown is handled, so this only sees later presses: another finger.
  const other = () => lp.cancel()
  const scrolled = () => lp.cancel()
  const opts = { capture: true } as const
  const watch = () => {
    window.addEventListener('pointermove', move, opts)
    window.addEventListener('pointerup', up, opts)
    window.addEventListener('pointercancel', drop, opts)
    window.addEventListener('pointerdown', other, opts)
    document.addEventListener('scroll', scrolled, opts) // scroll does not bubble, capture sees it
  }
  function unwatch() {
    window.removeEventListener('pointermove', move, opts)
    window.removeEventListener('pointerup', up, opts)
    window.removeEventListener('pointercancel', drop, opts)
    window.removeEventListener('pointerdown', other, opts)
    document.removeEventListener('scroll', scrolled, opts)
  }
  onCleanup(drop)

  return {
    start(e: PointerEvent, name: string) {
      swallow = false
      lp.down(e.pointerId, name, e.clientX, e.clientY)
      watch()
    },
    /**
     * A `contextmenu` on an item. During a touch press it is the browser's own long press (Android, sometimes before our
     * 500 ms): it counts as ours, once. True when it was touch: the caller keeps both the browser and the app menu away.
     */
    contextMenu(e: MouseEvent): boolean {
      if (lp.active) {
        lp.fire()
        return true
      }
      return (e as PointerEvent).pointerType === 'touch'
    },
    /** True once after a long press fired: the click some browsers send when the finger lifts is not a tap. */
    takeClick(): boolean {
      const s = swallow
      swallow = false
      return s
    },
    /** A mouse or pen press: nothing left over from an earlier touch may eat its click. */
    reset() {
      swallow = false
    },
  }
}

/** A double tap's two taps come at most this far apart (ms). */
export const DOUBLE_TAP_MS = 350
/** When the last touch tap that opened something (a folder, a file) came, as an event `timeStamp`. */
let openedAt = Number.NEGATIVE_INFINITY

/**
 * A touch tap opens (spec §8.4), but double-tapping is a desktop habit: its second tap lands on whatever the first one
 * put under the finger (a cached folder's first row, say) and would open that too. A touch tap within the double-tap
 * interval of a tap that opened something is that second tap and does nothing. Module level: the list remounts when a
 * folder opens. `t` is the click's `timeStamp`.
 */
export function secondTap(t: number): boolean {
  return t >= openedAt && t - openedAt < DOUBLE_TAP_MS
}
/** The touch tap at `t` opened something. */
export function tapOpened(t: number): void {
  openedAt = t
}
/** Forgets the last opening tap and recorded pointer (tests start afresh). */
export function forgetTaps(): void {
  openedAt = Number.NEGATIVE_INFINITY
  lastPointer = null
}

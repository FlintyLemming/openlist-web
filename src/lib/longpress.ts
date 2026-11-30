/** Held this long without moving: a long press (spec §15: 长按 500ms 进入多选). */
export const LONG_PRESS_MS = 500
/** Moving farther than this is a scroll or a drag, not a press. */
export const PRESS_SLOP = 10

export interface PressTimers {
  set(fn: () => void, ms: number): unknown
  clear(id: unknown): void
}

// Looked up at call time, so fake timers installed later still apply.
const realTimers: PressTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
}

export interface LongPress {
  /** A finger went down on `key`. While another finger's press is tracked, a second finger cancels that press instead. */
  down(id: number, key: string, x: number, y: number): void
  /** The tracked finger moved: farther than the slop cancels the press. Other fingers are ignored. */
  move(id: number, x: number, y: number): void
  /** The tracked finger lifted: `long` if the press fired, `tap` if it was short, null if cancelled. Forgets the press. */
  up(id: number): 'long' | 'tap' | null
  /** Fires the pending press now (the browser long-pressed first). True once fired, also when it already was. */
  fire(): boolean
  /** Stops the pending fire; the press stays tracked (and reports null) until it ends. */
  cancel(): void
  /** Forgets everything (pointercancel, unmount). */
  end(): void
  /** A press is being tracked. */
  readonly active: boolean
}

/** The long-press state machine for one finger at a time; `onLong` gets the pressed item's key. */
export function createLongPress(onLong: (key: string) => void, timers: PressTimers = realTimers, ms = LONG_PRESS_MS, slop = PRESS_SLOP): LongPress {
  let p: { id: number; key: string; x: number; y: number; state: 'pending' | 'fired' | 'cancelled' } | null = null
  let timer: unknown = null
  const stop = () => {
    if (timer !== null) timers.clear(timer)
    timer = null
  }
  const fire = () => {
    if (!p || p.state === 'cancelled') return false
    if (p.state === 'pending') {
      stop()
      p.state = 'fired'
      onLong(p.key)
    }
    return true
  }
  const cancel = () => {
    stop()
    if (p && p.state === 'pending') p.state = 'cancelled'
  }
  return {
    down(id, key, x, y) {
      if (p && p.id !== id) return cancel()
      stop()
      p = { id, key, x, y, state: 'pending' }
      timer = timers.set(fire, ms)
    },
    move(id, x, y) {
      if (p?.id === id && p.state === 'pending' && Math.hypot(x - p.x, y - p.y) > slop) cancel()
    },
    up(id) {
      if (p?.id !== id) return null
      const r = p.state === 'fired' ? 'long' : p.state === 'pending' ? 'tap' : null
      stop()
      p = null
      return r
    },
    fire,
    cancel,
    end() {
      stop()
      p = null
    },
    get active() {
      return p !== null
    },
  }
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLongPress, LONG_PRESS_MS, PRESS_SLOP } from '~/lib/longpress'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('createLongPress', () => {
  it('fires after 500 ms held still, not before; the lift then reports a long press', () => {
    expect([LONG_PRESS_MS, PRESS_SLOP]).toEqual([500, 10])
    const onLong = vi.fn()
    const lp = createLongPress(onLong)
    lp.down(1, 'a', 10, 10)
    expect(lp.active).toBe(true)
    vi.advanceTimersByTime(499)
    expect(onLong).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onLong).toHaveBeenCalledExactlyOnceWith('a')
    expect(lp.up(1)).toBe('long')
    expect(lp.active).toBe(false)
  })

  it('a short press is a tap and never fires afterwards', () => {
    const onLong = vi.fn()
    const lp = createLongPress(onLong)
    lp.down(1, 'a', 10, 10)
    vi.advanceTimersByTime(200)
    expect(lp.up(1)).toBe('tap')
    vi.advanceTimersByTime(1000)
    expect(onLong).not.toHaveBeenCalled()
  })

  it('moving more than 10px cancels (a scroll); a small wobble does not', () => {
    const onLong = vi.fn()
    const lp = createLongPress(onLong)
    lp.down(1, 'a', 10, 10)
    lp.move(1, 17, 17) // 9.9px
    vi.advanceTimersByTime(500)
    expect(onLong).toHaveBeenCalledTimes(1)
    lp.up(1)
    lp.down(1, 'b', 10, 10)
    lp.move(1, 21, 10)
    vi.advanceTimersByTime(1000)
    expect(onLong).toHaveBeenCalledTimes(1)
    expect(lp.up(1)).toBeNull()
  })

  it('a move of exactly 10px still counts as held still; only more than 10px cancels', () => {
    const onLong = vi.fn()
    const lp = createLongPress(onLong)
    lp.down(1, 'a', 0, 0)
    lp.move(1, 6, 8) // exactly 10px
    vi.advanceTimersByTime(500)
    expect(onLong).toHaveBeenCalledExactlyOnceWith('a')
    expect(lp.up(1)).toBe('long')
  })

  it('another finger cancels the press; its moves and lifts are ignored', () => {
    const onLong = vi.fn()
    const lp = createLongPress(onLong)
    lp.down(1, 'a', 10, 10)
    lp.move(2, 100, 100)
    expect(lp.up(2)).toBeNull()
    expect(lp.active).toBe(true)
    lp.down(2, 'b', 50, 50)
    vi.advanceTimersByTime(1000)
    expect(onLong).not.toHaveBeenCalled()
    expect(lp.up(1)).toBeNull()
  })

  it('cancel stops the pending fire but keeps the press until it ends; end forgets it', () => {
    const onLong = vi.fn()
    const lp = createLongPress(onLong)
    lp.down(1, 'a', 10, 10)
    lp.cancel()
    expect(lp.active).toBe(true)
    vi.advanceTimersByTime(1000)
    expect(onLong).not.toHaveBeenCalled()
    lp.end()
    expect(lp.active).toBe(false)
    expect(lp.up(1)).toBeNull()
  })

  it('fire() runs it at once (the browser long-pressed first) and only once', () => {
    const onLong = vi.fn()
    const lp = createLongPress(onLong)
    expect(lp.fire()).toBe(false) // nothing held
    lp.down(1, 'a', 10, 10)
    vi.advanceTimersByTime(300)
    expect(lp.fire()).toBe(true)
    expect(onLong).toHaveBeenCalledExactlyOnceWith('a')
    vi.advanceTimersByTime(1000)
    expect(lp.fire()).toBe(true) // already fired: nothing more
    expect(onLong).toHaveBeenCalledTimes(1)
    expect(lp.up(1)).toBe('long')
  })

  it('a cancelled press cannot be fired', () => {
    const onLong = vi.fn()
    const lp = createLongPress(onLong)
    lp.down(1, 'a', 10, 10)
    lp.move(1, 40, 10)
    expect(lp.fire()).toBe(false)
    expect(onLong).not.toHaveBeenCalled()
  })

  it('takes injected timers and other limits', () => {
    const set = vi.fn(() => 7)
    const clear = vi.fn()
    const lp = createLongPress(vi.fn(), { set, clear }, 300, 4)
    lp.down(1, 'a', 0, 0)
    expect(set).toHaveBeenCalledWith(expect.any(Function), 300)
    lp.move(1, 5, 0)
    expect(clear).toHaveBeenCalledWith(7)
  })
})

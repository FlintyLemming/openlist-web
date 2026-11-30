import { describe, expect, it } from 'vitest'
import { createSwipeTracker, swipeDirection } from '~/lib/swipe'

describe('swipeDirection', () => {
  it('the brief: ≥ 60px across, 1.5× more across than down, within 600 ms', () => {
    expect(swipeDirection({ x: 300, y: 100, t: 0 }, { x: 200, y: 110, t: 200 })).toBe('left')
    expect(swipeDirection({ x: 100, y: 100, t: 0 }, { x: 180, y: 105, t: 200 })).toBe('right')
    expect(swipeDirection({ x: 100, y: 100, t: 0 }, { x: 140, y: 100, t: 200 })).toBeNull() // 不足 60px
    expect(swipeDirection({ x: 100, y: 100, t: 0 }, { x: 200, y: 190, t: 200 })).toBeNull() // 太斜
    expect(swipeDirection({ x: 300, y: 100, t: 0 }, { x: 200, y: 100, t: 900 })).toBeNull() // 太慢
  })

  it('counts the limits themselves: exactly 60px, exactly 600 ms; exactly 1.5× is too steep', () => {
    expect(swipeDirection({ x: 0, y: 0, t: 0 }, { x: 60, y: 0, t: 100 })).toBe('right')
    expect(swipeDirection({ x: 0, y: 0, t: 0 }, { x: -59, y: 0, t: 100 })).toBeNull()
    expect(swipeDirection({ x: 0, y: 0, t: 0 }, { x: -80, y: 0, t: 600 })).toBe('left')
    expect(swipeDirection({ x: 0, y: 0, t: 0 }, { x: -80, y: 0, t: 601 })).toBeNull()
    expect(swipeDirection({ x: 0, y: 0, t: 0 }, { x: 90, y: 60, t: 100 })).toBeNull()
    expect(swipeDirection({ x: 0, y: 0, t: 0 }, { x: 90, y: -59, t: 100 })).toBe('right')
  })

  it('takes another threshold', () => {
    expect(swipeDirection({ x: 0, y: 0, t: 0 }, { x: 70, y: 0, t: 100 }, 80)).toBeNull()
    expect(swipeDirection({ x: 0, y: 0, t: 0 }, { x: 30, y: 0, t: 100 }, 20)).toBe('right')
  })
})

describe('createSwipeTracker', () => {
  const at = (x: number, t = 0) => ({ x, y: 100, t })

  it('one finger across gives the direction, once', () => {
    const tr = createSwipeTracker()
    tr.start(at(300), 1)
    expect(tr.end(at(200, 150), 0)).toBe('left')
    expect(tr.end(at(100, 160), 0)).toBeNull() // nothing tracked any more
  })

  it('a second finger (a pinch) gives nothing, and the next one-finger swipe works again', () => {
    const tr = createSwipeTracker()
    tr.start(at(300), 1)
    tr.start(at(320), 2)
    expect(tr.end(at(200, 150), 1)).toBeNull() // a finger is still down
    expect(tr.end(at(180, 160), 0)).toBeNull()
    tr.start(at(100), 1)
    expect(tr.end(at(200, 100), 0)).toBe('right')
  })

  it('a start where swiping is not allowed gives nothing', () => {
    const tr = createSwipeTracker()
    tr.start(at(300), 1, true)
    expect(tr.end(at(100, 100), 0)).toBeNull()
  })

  it('a cancelled touch gives nothing', () => {
    const tr = createSwipeTracker()
    tr.start(at(300), 1)
    tr.cancel()
    expect(tr.end(at(100, 100), 0)).toBeNull()
  })

  it('a fresh single touch recovers from a gesture whose last finger lifted elsewhere', () => {
    const tr = createSwipeTracker()
    tr.start(at(300), 1)
    tr.start(at(300), 2) // the end of this pinch is never seen
    tr.start(at(300), 1)
    expect(tr.end(at(200, 100), 0)).toBe('left')
  })

  it('uses its threshold', () => {
    const tr = createSwipeTracker(100)
    tr.start(at(300), 1)
    expect(tr.end(at(220, 100), 0)).toBeNull()
  })
})

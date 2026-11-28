import { describe, expect, it } from 'vitest'
import { visibleRange } from '~/lib/virtual'

describe('visibleRange', () => {
  it('computes the window with overscan', () => {
    expect(visibleRange(0, 280, 28, 1000)).toEqual({ start: 0, end: 20 })
    expect(visibleRange(2800, 280, 28, 1000)).toEqual({ start: 90, end: 120 })
  })
  it('clamps to the item count and to negative scroll', () => {
    expect(visibleRange(0, 280, 28, 5)).toEqual({ start: 0, end: 5 })
    expect(visibleRange(-50, 280, 28, 1000)).toEqual({ start: 0, end: 20 })
    expect(visibleRange(99999, 280, 28, 100)).toEqual({ start: 100, end: 100 })
  })
})

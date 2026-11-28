import { describe, expect, it } from 'vitest'
import { clampMenuPosition } from '~/lib/menu-position'

describe('clampMenuPosition', () => {
  it('pulls a menu back inside the viewport', () => {
    expect(clampMenuPosition(1190, 700, 200, 300, 1200, 800)).toEqual({ x: 996, y: 496 })
  })
  it('keeps an in-bounds position', () => {
    expect(clampMenuPosition(10, 10, 200, 300, 1200, 800)).toEqual({ x: 10, y: 10 })
  })
  it('never goes below the margin when the menu is larger than the viewport', () => {
    expect(clampMenuPosition(50, 50, 2000, 2000, 1200, 800)).toEqual({ x: 4, y: 4 })
  })
})

import { describe, expect, it } from 'vitest'
import { createSpeedTracker, etaParts } from '~/lib/speed'

describe('speed', () => {
  it('tracks smoothed speed, resets on retry/state change/finish, and forgets evicted ids', () => {
    const s = createSpeedTracker()
    expect(s.update('a', { progress: 10, total: 1000, state: 1, t: 0 })).toEqual({ speed: 0, eta: null })
    expect(s.update('a', { progress: 30, total: 1000, state: 1, t: 2000 })).toEqual({ speed: 100, eta: 7 })
    const r = s.update('a', { progress: 40, total: 1000, state: 1, t: 4000 })
    expect(r.speed).toBeCloseTo(85, 6)
    expect(r.eta).toBeCloseTo(600 / 85, 6)
    expect(s.update('a', { progress: 5, total: 1000, state: 1, t: 6000 })).toEqual({ speed: 0, eta: null })
    s.update('a', { progress: 10, total: 1000, state: 1, t: 8000 })
    expect(s.update('a', { progress: 10, total: 1000, state: 8, t: 10000 })).toEqual({ speed: 0, eta: null })
    expect(s.update('a', { progress: 0, total: 1000, state: 2, t: 12000 })).toEqual({ speed: 0, eta: null })
    expect(s.update('b', { progress: 50, total: 0, state: 1, t: 0 })).toEqual({ speed: 0, eta: null })
    expect(s.update('b', { progress: 60, total: 0, state: 1, t: 2000 })).toEqual({ speed: 0, eta: null })
    expect(s.update('b', { progress: 60, total: -1, state: 1, t: 4000 })).toEqual({ speed: 0, eta: null })
    s.update('c', { progress: 0, total: 1000, state: 1, t: 0 })
    s.update('c', { progress: 20, total: 1000, state: 1, t: 2000 })
    expect(s.update('c', { progress: 20, total: 1000, state: 1, t: 4000 }).speed).toBeCloseTo(70, 6)
    expect(s.update('c', { progress: 20, total: 1000, state: 1, t: 4000 }).speed).toBeCloseTo(70, 6)
    s.forget(new Set(['c']))
    expect(s.update('a', { progress: 10, total: 1000, state: 1, t: 20000 })).toEqual({ speed: 0, eta: null })
    s.reset()
    expect(s.update('c', { progress: 30, total: 1000, state: 1, t: 6000 })).toEqual({ speed: 0, eta: null })
  })

  it('splits eta seconds into display parts', () => {
    expect([7, 0.2, 240, 241, 3600, 5400, 7199, 90000].map(etaParts)).toEqual([
      { key: 'sec', a: 7, b: 0 },
      { key: 'sec', a: 1, b: 0 },
      { key: 'min', a: 4, b: 0 },
      { key: 'min', a: 5, b: 0 },
      { key: 'hour', a: 1, b: 0 },
      { key: 'hour', a: 1, b: 30 },
      { key: 'hour', a: 2, b: 0 },
      { key: 'day', a: 1, b: 1 },
    ])
  })
})

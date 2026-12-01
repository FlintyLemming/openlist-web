import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startPolling, type Visibility } from '~/state/poll'

function fakeDoc(v: DocumentVisibilityState = 'visible') {
  const fns = new Set<() => void>()
  const d: Visibility & { set(x: DocumentVisibilityState): void; listeners(): number } = {
    visibilityState: v,
    addEventListener: (_: 'visibilitychange', f: () => void) => void fns.add(f),
    removeEventListener: (_: 'visibilitychange', f: () => void) => void fns.delete(f),
    set(x: DocumentVisibilityState) {
      ;(d as { visibilityState: DocumentVisibilityState }).visibilityState = x
      for (const f of [...fns]) f()
    },
    listeners: () => fns.size,
  }
  return d
}

describe('startPolling', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('runs at once, then `every` ms after the previous run finished (never overlapping)', async () => {
    const run = vi.fn(() => new Promise<void>((r) => setTimeout(r, 500)))
    const stop = startPolling(run, 2000, { doc: fakeDoc() })
    expect(run).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(2499)
    expect(run).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(run).toHaveBeenCalledTimes(2)
    stop()
  })

  it('pauses while the tab is hidden and polls at once when it is back, without doubling up', async () => {
    const doc = fakeDoc()
    const run = vi.fn(async () => {})
    const stop = startPolling(run, 2000, { doc })
    await vi.advanceTimersByTimeAsync(500)
    doc.set('hidden')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(run).toHaveBeenCalledTimes(1)
    doc.set('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1999)
    expect(run).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(run).toHaveBeenCalledTimes(3)
    stop()
    expect(doc.listeners()).toBe(0)
  })

  it('skips its ticks while not allowed and picks up once allowed', async () => {
    let ok = false
    const run = vi.fn(async () => {})
    const stop = startPolling(run, 2000, { doc: fakeDoc(), allowed: () => ok })
    await vi.advanceTimersByTimeAsync(4000)
    expect(run).not.toHaveBeenCalled()
    ok = true
    await vi.advanceTimersByTimeAsync(2000)
    expect(run).toHaveBeenCalledTimes(1)
    stop()
  })

  it('keeps going after a run fails, and stops for good', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(undefined)
    const stop = startPolling(run, 2000, { doc: fakeDoc() })
    await vi.advanceTimersByTimeAsync(2000)
    expect(run).toHaveBeenCalledTimes(2)
    stop()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(run).toHaveBeenCalledTimes(2)
  })
})

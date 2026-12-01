export interface Sample {
  progress: number
  total: number
  state: number
  t: number
}

interface Entry {
  bytes: number
  state: number
  t: number
  speed: number
}

const ZERO = { speed: 0, eta: null } as const

export function createSpeedTracker(alpha = 0.3) {
  const map = new Map<string, Entry>()

  function update(id: string, s: Sample): { speed: number; eta: number | null } {
    if (s.state === 2 || s.state === 4 || s.state === 7 || !Number.isFinite(s.total) || s.total <= 0) {
      map.delete(id)
      return ZERO
    }
    const bytes = (s.progress / 100) * s.total
    const prev = map.get(id)
    if (!prev || prev.state !== s.state || bytes < prev.bytes) {
      map.set(id, { bytes, state: s.state, t: s.t, speed: 0 })
      return ZERO
    }
    const dt = s.t - prev.t
    let speed = prev.speed
    if (dt > 0) {
      const inst = ((bytes - prev.bytes) / dt) * 1000
      speed = prev.speed > 0 ? alpha * inst + (1 - alpha) * prev.speed : inst
      map.set(id, { bytes, state: s.state, t: s.t, speed })
    }
    const eta = speed > 0 ? Math.max(0, (s.total - bytes) / speed) : null
    return { speed, eta }
  }

  function forget(keep: ReadonlySet<string>): void {
    for (const id of map.keys()) if (!keep.has(id)) map.delete(id)
  }

  function reset(): void {
    map.clear()
  }

  return { update, forget, reset }
}

export function etaParts(seconds: number): { key: 'sec' | 'min' | 'hour' | 'day'; a: number; b: number } {
  const s = Math.max(0, seconds)
  if (s < 60) {
    const sec = Math.max(1, Math.round(s))
    return sec >= 60 ? { key: 'min', a: 1, b: 0 } : { key: 'sec', a: sec, b: 0 }
  }
  if (s < 3600) {
    const min = Math.ceil(s / 60)
    return min >= 60 ? { key: 'hour', a: 1, b: 0 } : { key: 'min', a: min, b: 0 }
  }
  if (s < 86400) {
    let h = Math.floor(s / 3600)
    let m = Math.ceil((s % 3600) / 60)
    if (m >= 60) {
      h++
      m = 0
    }
    if (h >= 24) return { key: 'day', a: Math.floor(h / 24), b: h % 24 }
    return { key: 'hour', a: h, b: m }
  }
  return { key: 'day', a: Math.floor(s / 86400), b: Math.floor((s % 86400) / 3600) }
}

import { readJSON, writeJSON } from './storage'

/** [path, position in seconds, duration in seconds], oldest first. */
type Entry = [string, number, number]

const MIN_SECONDS = 10
const END_RATIO = 0.95

/**
 * Where each video was left (spec §9.3). A record is only offered while it lies between 10 seconds and 95 % of the
 * duration; saving a position outside that range forgets the file. At most `max` records are kept, the one saved
 * longest ago is dropped first.
 */
export function createResumeStore(storage: Storage, key = 'olw.resume', max = 200) {
  const load = (): Entry[] => {
    const v = readJSON<unknown>(key, [], storage)
    return Array.isArray(v) ? v.filter((e): e is Entry => Array.isArray(e) && typeof e[0] === 'string' && Number.isFinite(e[1]) && Number.isFinite(e[2])) : []
  }
  return {
    get(path: string): number | null {
      const e = load().find((x) => x[0] === path)
      return e && e[1] >= MIN_SECONDS && e[1] <= e[2] * END_RATIO ? e[1] : null
    },
    set(path: string, pos: number, duration: number): void {
      if (!Number.isFinite(pos) || !Number.isFinite(duration) || duration <= 0) return
      const list = load().filter((x) => x[0] !== path)
      if (pos >= MIN_SECONDS && pos <= duration * END_RATIO) list.push([path, pos, duration])
      writeJSON(key, list.slice(-max), storage)
    },
  }
}

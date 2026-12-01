import { readJSON, writeJSON } from '~/lib/storage'
import { account } from '~/state/session'

const KEY = 'olw.offlineDir'

export function readLastDir(): string | null {
  const who = account()
  if (!who) return null
  const raw = readJSON<unknown>(KEY, null)
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as { owner?: unknown; dir?: unknown }
  return o.owner === who && typeof o.dir === 'string' && o.dir.length > 0 ? o.dir : null
}

export function writeLastDir(dir: string): void {
  const who = account()
  if (!who) return
  writeJSON(KEY, { owner: who, dir })
}

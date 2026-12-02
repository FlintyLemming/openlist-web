import type { Share } from '~/api/share'

export type ShareStatus = 'ok' | 'disabled' | 'expired' | 'limit' | 'empty' | 'no_perm'

export function deriveShareStatus(
  s: Share,
  now: Date,
  who: { username: string; canShare: boolean },
): ShareStatus {
  if (s.disabled) return 'disabled'
  if (s.expires) {
    const d = new Date(s.expires)
    if (!Number.isNaN(d.getTime()) && d.getFullYear() > 1 && d.getTime() <= now.getTime()) return 'expired'
  }
  if (s.max_accessed > 0 && s.accessed >= s.max_accessed) return 'limit'
  if (!s.files || s.files.length === 0) return 'empty'
  if (s.creator === who.username && !who.canShare) return 'no_perm'
  return 'ok'
}

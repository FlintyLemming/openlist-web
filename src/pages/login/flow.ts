import type { Resp } from '~/api/http'
import { navigate, parseLocation } from '~/state/router'

const SALT = '-https://github.com/alist-org/alist'

export async function hashPassword(pwd: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pwd + SALT))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

export type LoginOutcome =
  | { kind: 'ok'; token: string }
  | { kind: 'need-otp' }
  | { kind: 'too-many' }
  | { kind: 'error'; message: string }

export function interpretLogin(r: Resp<{ token: string } | null>): LoginOutcome {
  if (r.code === 200 && r.data?.token) return { kind: 'ok', token: r.data.token }
  if (r.code === 402) return { kind: 'need-otp' }
  if (r.code === 429) return { kind: 'too-many' }
  return { kind: 'error', message: r.message }
}

/** Token carried by a popup's postMessage, only when it comes from the API origin. */
export function acceptSsoMessage(e: { origin: string; data: unknown }, apiOrigin: string): string | null {
  if (e.origin !== apiOrigin) return null
  const d = e.data
  if (typeof d !== 'object' || d === null) return null
  const tok = (d as { token?: unknown }).token
  return typeof tok === 'string' && tok !== '' ? tok : null
}

/** Same-site path (single leading slash) from `?redirect=`, else '/'. */
export function redirectTarget(query: URLSearchParams): string {
  const r = query.get('redirect')
  if (!r || !r.startsWith('/') || r.startsWith('//') || r.startsWith('/\\')) return '/'
  return r
}

/** Goes to `?redirect=` (see `refOf`): an encoded path, so its first '?' starts the query, never a name. */
export function goRedirect(query: URLSearchParams): void {
  const target = redirectTarget(query)
  const i = target.indexOf('?')
  const l = parseLocation('/', i < 0 ? target : target.slice(0, i), i < 0 ? '' : target.slice(i))
  navigate(l.path, { replace: true, query: Object.fromEntries(l.query) })
}

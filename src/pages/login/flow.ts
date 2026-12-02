import type { Resp } from '~/api/http'
import type { DictKey } from '~/i18n'
import { sha256Sync } from '~/lib/sha256'
import type { IconName } from '~/ui/Icon'
import { navigate, parseLocation } from '~/state/router'

const SALT = '-https://github.com/alist-org/alist'

export async function hashPassword(pwd: string): Promise<string> {
  const data = new TextEncoder().encode(pwd + SALT)
  const bytes = globalThis.crypto?.subtle
    ? new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', data))
    : sha256Sync(data)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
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

/** The SSO button for `sso_login_platform` (spec §12.1): the platform's mark and name; the old frontend's sign-in icon otherwise. */
export function ssoButton(platform: string): { icon: IconName; label: DictKey } {
  const known: Record<string, { icon: IconName; label: DictKey }> = {
    Github: { icon: 'github', label: 'login.sso_github' },
    Microsoft: { icon: 'microsoft', label: 'login.sso_microsoft' },
    Google: { icon: 'google', label: 'login.sso_google' },
    Dingtalk: { icon: 'dingtalk', label: 'login.sso_dingtalk' },
    Feishu: { icon: 'login', label: 'login.sso_feishu' },
    Casdoor: { icon: 'login', label: 'login.sso_casdoor' },
    OIDC: { icon: 'login', label: 'login.sso_oidc' },
  }
  return known[platform] ?? { icon: 'login', label: 'login.sso' }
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

import { joinPath } from './path'
import { hrefFor } from '~/state/router'

export const SHARE_ID_MAX = 64

/** Matches OpenList v4.2.10 custom share ID rules (`^[\w\p{Han}\-]+$`, rune length <= 64). */
const ID_RE = /^[\w\p{Script=Han}-]+$/u

export function validShareId(id: string): boolean {
  return ID_RE.test(id) && [...id].length <= SHARE_ID_MAX
}

const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
const CODE_LEN = 5

function cryptoUnit(): number {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return buf[0]! / 0x1_0000_0000
}

export function randomCode(rand: () => number = cryptoUnit): string {
  let out = ''
  for (let i = 0; i < CODE_LEN; i++) {
    const idx = Math.min(CODE_CHARS.length - 1, Math.max(0, Math.floor(rand() * CODE_CHARS.length)))
    out += CODE_CHARS[idx]!
  }
  return out
}

export type Expiry = 'never' | '1d' | '7d' | '30d' | 'custom'

const DAYS_MS = 86_400_000
const PRESET_DAYS: Record<Exclude<Expiry, 'never' | 'custom'>, number> = {
  '1d': 1,
  '7d': 7,
  '30d': 30,
}

export function expiresAt(e: Expiry, now: Date, custom?: string): string | null {
  if (e === 'never') return null
  if (e === 'custom') {
    if (!custom) return null
    const d = new Date(custom)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }
  return new Date(now.getTime() + PRESET_DAYS[e] * DAYS_MS).toISOString()
}

export function shareFiles(base: string, dir: string, names: readonly string[]): string[] {
  return names.map((name) => joinPath(base, dir, name))
}

export function shareLink(origin: string, basePath: string, id: string): string {
  return origin.replace(/\/+$/, '') + hrefFor(basePath, '/@s/' + id)
}

export function shareText(
  link: string,
  pwd: string,
  tr: (key: 'share.text_link' | 'share.text_code', p: Record<string, string>) => string,
): string {
  const first = tr('share.text_link', { link })
  return pwd ? `${first}\n${tr('share.text_code', { pwd })}` : first
}

const pad2 = (n: number) => String(n).padStart(2, '0')

export function toDateTimeLocal(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

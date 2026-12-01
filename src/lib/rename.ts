export type RenameRule =
  | { kind: 'replace'; find: string; replace: string; regex: boolean; caseSensitive: boolean }
  | { kind: 'affix'; prefix: string; suffix: string }
  | { kind: 'sequence'; template: string; start: number; step: number }

export interface RenamePreview {
  from: string
  to: string
  conflict: boolean
  unchanged: boolean
  /** Part of a ring of names that swap places (a → b, b → a): no order can run it without overwriting a file. */
  cycle: boolean
}

export type RenamePair = { from: string; to: string }

/** A usable file name: not blank, not `.` / `..`, no path separators. */
export function isValidName(name: string): boolean {
  const n = name.trim()
  return n !== '' && n !== '.' && n !== '..' && !/[/\\]/.test(name)
}

/** Splits at the last dot; dotfiles and names ending in a dot have no extension. */
function splitExt(name: string): { base: string; ext: string } {
  const i = name.lastIndexOf('.')
  return i <= 0 || i === name.length - 1 ? { base: name, ext: '' } : { base: name.slice(0, i), ext: name.slice(i) }
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function applyRule(name: string, i: number, rule: RenameRule): string {
  if (rule.kind === 'affix') {
    const { base, ext } = splitExt(name)
    return rule.prefix + base + rule.suffix + ext
  }
  if (rule.kind === 'sequence') {
    const { base, ext } = splitExt(name)
    const n = rule.start + i * rule.step
    return rule.template.replace(/\{(?:n(?::(\d+))?|(name)|(ext))\}/g, (m, w: string | undefined, nm: string | undefined) =>
      nm ? base : m.startsWith('{ext') ? ext : String(n).padStart(Number(w ?? 0), '0'),
    )
  }
  if (rule.find === '') return name
  try {
    const re = new RegExp(rule.regex ? rule.find : escapeRe(rule.find), rule.caseSensitive ? 'g' : 'gi')
    return rule.regex ? name.replace(re, rule.replace) : name.replace(re, () => rule.replace)
  } catch {
    return name // an incomplete regex while typing
  }
}

/**
 * New names for `names` in order. A row conflicts when its new name is invalid, repeats another new name, belongs to an
 * `existing` entry outside the batch, or takes part in a ring of swaps; rows that keep their name never conflict. A new
 * name that another row gives up (1 → 2 while 2 → 3) is fine: `orderRenames` runs that row first.
 */
export function previewRename(names: readonly string[], rule: RenameRule, existing: readonly string[]): RenamePreview[] {
  const to = names.map((n, i) => applyRule(n, i, rule))
  const count = new Map<string, number>()
  for (const n of to) count.set(n, (count.get(n) ?? 0) + 1)
  const batch = new Set(names)
  const outside = new Set(existing.filter((e) => !batch.has(e)))
  const ring = new Set<string>()
  walk(
    names.flatMap((from, i) => (to[i] === from ? [] : [{ from, to: to[i]! }])),
    (_, r) => r.forEach((p) => ring.add(p.from)),
  )
  return names.map((from, i) => {
    const next = to[i]!
    const unchanged = next === from
    const cycle = !unchanged && ring.has(from)
    return { from, to: next, unchanged, cycle, conflict: !unchanged && (cycle || !isValidName(next) || count.get(next)! > 1 || outside.has(next)) }
  })
}

/**
 * Follows each pair to the pair that frees its new name (a → b waits for b → c). Old names are unique and so are new
 * ones, so the pairs form chains and rings: `visit` gets each chain in the order it must run (from its end), or a ring.
 */
function walk(pairs: readonly RenamePair[], visit: (chain: RenamePair[] | null, ring: RenamePair[]) => void): void {
  const bySrc = new Map(pairs.map((p) => [p.from, p]))
  const seen = new Set<string>()
  for (const start of pairs) {
    if (seen.has(start.from)) continue
    const chain: RenamePair[] = []
    const here = new Set<string>()
    let p: RenamePair | undefined = start
    while (p && !seen.has(p.from) && !here.has(p.from)) {
      here.add(p.from)
      chain.push(p)
      p = bySrc.get(p.to)
    }
    for (const q of chain) seen.add(q.from)
    if (p && here.has(p.from)) visit(null, chain.slice(chain.indexOf(p)))
    else visit(chain.reverse(), [])
  }
}

/** The names differ in letter case only (IMG_1.JPG → IMG_1.jpg): storage that ignores case sees the same file. */
export const caseOnly = (from: string, to: string): boolean => from !== to && from.toLowerCase() === to.toLowerCase()

const randomTag = () => Math.floor(Math.random() * 36 ** 6).toString(36).padStart(6, '0')

/** File systems cap a name at 255 bytes (UTF-8 on the storages OpenList serves). */
const MAX_NAME_BYTES = 255
const utf8 = new TextEncoder()
const byteLen = (s: string) => utf8.encode(s).length

/** `s` cut to at most `max` UTF-8 bytes, never inside a character. */
function cutBytes(s: string, max: number): string {
  let out = ''
  let n = 0
  for (const ch of s) {
    const b = byteLen(ch)
    if (n + b > max) break
    out += ch
    n += b
  }
  return out
}

/**
 * A temporary name for `name`, `IMG_1.olw-tmp-k3j9x2.JPG` (the extension stays), that none of `taken` has, ignoring case.
 * It stays within 255 bytes: a long base is cut, and an extension too long to keep is left off. The server still refuses
 * a name it knows and this list misses: renames never overwrite.
 */
export function tempName(name: string, taken: Iterable<string>, tag: () => string = randomTag): string {
  const lower = new Set(Array.from(taken, (n) => n.toLowerCase()))
  const { base, ext } = splitExt(name)
  for (let i = 0; ; i++) {
    const mid = `.olw-tmp-${tag()}`
    const tail = byteLen(mid + ext) < MAX_NAME_BYTES ? mid + ext : mid
    const n = cutBytes(base, MAX_NAME_BYTES - byteLen(tail)) + tail
    if (!lower.has(n.toLowerCase()) || i >= 99) return n
  }
}

/**
 * The pairs in an order where no rename lands on a name another pair's file still holds (3 → 4, then 2 → 3, then
 * 1 → 2). null when some names swap places, which no order can do.
 */
export function orderRenames(pairs: readonly RenamePair[]): RenamePair[] | null {
  const out: RenamePair[] = []
  let ring = false
  walk(pairs, (chain) => {
    if (chain) out.push(...chain)
    else ring = true
  })
  return ring ? null : out
}

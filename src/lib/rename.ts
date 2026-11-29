export type RenameRule =
  | { kind: 'replace'; find: string; replace: string; regex: boolean; caseSensitive: boolean }
  | { kind: 'affix'; prefix: string; suffix: string }
  | { kind: 'sequence'; template: string; start: number; step: number }

export interface RenamePreview {
  from: string
  to: string
  conflict: boolean
  unchanged: boolean
}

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
 * New names for `names` in order. A row conflicts when its new name is invalid, repeats another new name
 * or belongs to an `existing` entry outside the batch; rows that keep their name never conflict.
 */
export function previewRename(names: readonly string[], rule: RenameRule, existing: readonly string[]): RenamePreview[] {
  const to = names.map((n, i) => applyRule(n, i, rule))
  const count = new Map<string, number>()
  for (const n of to) count.set(n, (count.get(n) ?? 0) + 1)
  const batch = new Set(names)
  const outside = new Set(existing.filter((e) => !batch.has(e)))
  return names.map((from, i) => {
    const next = to[i]!
    const unchanged = next === from
    return { from, to: next, unchanged, conflict: !unchanged && (!isValidName(next) || count.get(next)! > 1 || outside.has(next)) }
  })
}

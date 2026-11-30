/** Collapse duplicate slashes, ensure a leading slash, drop the trailing one. */
export function normalizePath(p: string): string {
  const parts = p.split('/').filter(Boolean)
  return '/' + parts.join('/')
}

export function joinPath(...parts: string[]): string {
  return normalizePath(parts.join('/'))
}

export function dirname(p: string): string {
  const n = normalizePath(p)
  const i = n.lastIndexOf('/')
  return i <= 0 ? '/' : n.slice(0, i)
}

export function basename(p: string): string {
  const n = normalizePath(p)
  return n.slice(n.lastIndexOf('/') + 1)
}

/** Lower-case extension without the dot; '' for none or dotfiles like `.bashrc`. */
export function extname(name: string): string {
  const i = name.lastIndexOf('.')
  if (i <= 0 || i === name.length - 1) return ''
  return name.slice(i + 1).toLowerCase()
}

export function encodePath(p: string): string {
  return p.split('/').map(encodeURIComponent).join('/')
}

/** Per-segment decode; segments with malformed `%` sequences are kept as-is. */
export function decodePath(p: string): string {
  return p
    .split('/')
    .map((s) => {
      try {
        return decodeURIComponent(s)
      } catch {
        return s
      }
    })
    .join('/')
}

/** The last `n` crumbs of `path` (the root counts as one, named ''), and whether earlier ones were left out. */
export function lastSegments(path: string, n: number): { names: string[]; cut: boolean } {
  const all = ['', ...normalizePath(path).split('/').filter(Boolean)]
  return { names: all.slice(-n), cut: all.length > n }
}

/** True when `a` is a strict ancestor directory of `p`. */
export function isAncestor(a: string, p: string): boolean {
  const na = normalizePath(a)
  const np = normalizePath(p)
  if (na === np) return false
  return na === '/' || np.startsWith(na + '/')
}

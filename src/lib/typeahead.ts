/** Type-to-select buffer: keys typed less than `timeoutMs` apart build one word. */
export function createTypeahead(timeoutMs = 500, now: () => number = () => Date.now()): (ch: string) => string {
  let word = ''
  let last = -Infinity
  return (ch) => {
    const t = now()
    word = t - last > timeoutMs ? ch : word + ch
    last = t
    return word
  }
}

const runs = (s: string) => s.toLowerCase().match(/\d+|\D+/g) ?? []
const isDigits = (s: string) => s.charCodeAt(0) >= 48 && s.charCodeAt(0) <= 57
const value = (digits: string) => digits.replace(/^0+(?=\d)/, '')

/**
 * Case-insensitive prefix match where digit runs compare by value, so `file-12`
 * matches `file-0012.txt` the way natural sorting orders it. The last typed run
 * may also be the start of a longer run (`file-0` → `file-0001`, `fi` → `file`).
 */
function matches(name: string, prefix: string): boolean {
  const want = runs(prefix)
  const have = runs(name)
  if (want.length > have.length) return false
  return want.every((w, i) => {
    const h = have[i]!
    if (isDigits(w) !== isDigits(h)) return false
    const last = i === want.length - 1
    if (isDigits(w) && value(w) === value(h)) return true
    return last ? h.startsWith(w) : h === w
  })
}

/** The first name after `from` (exclusive, wrapping around) that starts with `prefix`; from the top when `from` is null. */
export function findByPrefix(order: readonly string[], prefix: string, from: string | null): string | null {
  const n = order.length
  const start = from === null ? 0 : order.indexOf(from) + 1
  for (let k = 0; k < n; k++) {
    const name = order[(start + k) % n]!
    if (matches(name, prefix)) return name
  }
  return null
}

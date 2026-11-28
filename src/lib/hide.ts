const REGEX_LINE = /^\/(.*)\/([a-z]*)$/

/**
 * One rule per line: `/pattern/flags` is a regex (invalid ones are skipped),
 * any other non-blank line matches literally as a substring.
 */
export function parseHideRules(text: string): RegExp[] {
  const rules: RegExp[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const m = REGEX_LINE.exec(line)
    try {
      rules.push(m ? new RegExp(m[1], m[2]) : new RegExp(line.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')))
    } catch {
      // bad pattern or flags: ignore this line
    }
  }
  return rules
}

export function isHidden(path: string, rules: readonly RegExp[]): boolean {
  return rules.some((r) => {
    r.lastIndex = 0
    return r.test(path)
  })
}

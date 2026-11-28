import { describe, expect, it } from 'vitest'
import { isHidden, parseHideRules } from '~/lib/hide'

describe('hide', () => {
  const rules = parseHideRules('/\\/README.md/i\n\n  \n/^\\/tmp\\//\nplain.txt\n/[/')
  it('parses regex lines, literal lines and skips bad ones', () => {
    expect(rules).toHaveLength(3)
  })
  it('matches', () => {
    expect(isHidden('/x/readme.md', rules)).toBe(true)
    expect(isHidden('/tmp/a', rules)).toBe(true)
    expect(isHidden('/a/plain.txt', rules)).toBe(true)
    expect(isHidden('/a/b.txt', rules)).toBe(false)
    expect(isHidden('/a/plainxtxt', rules)).toBe(false)
  })
  it('is stable with global flag', () => {
    const r = parseHideRules('/a/g')
    expect(isHidden('/a', r)).toBe(true)
    expect(isHidden('/a', r)).toBe(true)
  })
})

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NARROW_QUERY } from '~/state/viewport'

// Read from disk (tests run from the project root): vitest hands CSS imports back empty.
const read = (f: string) => readFileSync(resolve('src/styles', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const files = { 'mobile.css': read('mobile.css'), 'touch.css': read('touch.css') }

/** Top-level statements: [prelude, body] for rules and at-rules alike. */
function statements(text: string): [string, string][] {
  const out: [string, string][] = []
  let depth = 0
  let start = 0
  let open = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{' && depth++ === 0) open = i
    else if (text[i] === '}' && --depth === 0) {
      out.push([text.slice(start, open).trim(), text.slice(open + 1, i)])
      start = i + 1
    }
  }
  return out
}
const queries = (css: string) => statements(css).filter(([p]) => p.startsWith('@media')).map(([p]) => p.slice(6).trim())

describe('mobile.css and touch.css (phones and touch screens only)', () => {
  it('have no motion: the drawer, the sheet and the selection bar appear at once (spec §6.3, §15)', () => {
    for (const css of Object.values(files)) expect(css).not.toMatch(/transform|translate|animation|transition|scale\(/)
  })

  it('use tokens only, so the dark theme needs nothing more', () => {
    for (const css of Object.values(files)) expect(css.match(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/gi)).toBeNull()
  })

  it('mobile.css applies only below the breakpoint the code uses; touch.css only to a coarse pointer', () => {
    expect(queries(files['mobile.css'])).toEqual([NARROW_QUERY, `${NARROW_QUERY} and (pointer: coarse)`])
    expect(queries(files['touch.css'])).toEqual(['(pointer: coarse)'])
  })

  it('outside those queries they style only parts that exist on phones and touch screens alone (a desktop with a mouse is untouched)', () => {
    const own = /^\.(topbar-ico|drawer[\w-]*|sheet-scrim|menu\.sheet|selbar[\w-]*|ft\.selecting|fg\.selecting)\b/
    const bad = Object.values(files)
      .flatMap((css) => statements(css))
      .filter(([p]) => !p.startsWith('@media'))
      .flatMap(([p]) => p.split(',').map((s) => s.trim()))
      .filter((s) => !own.test(s))
    expect(bad).toEqual([])
  })
})

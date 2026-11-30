import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Read from disk (tests run from the project root): vitest hands CSS imports, ?raw too, back empty.
const css = readFileSync(resolve('src/styles/overlay.css'), 'utf8')

describe('rendered Markdown (.md)', () => {
  it('contains its paint, so a box borrowing a fixed-position app class stays inside the document', () => {
    const rule = css.match(/(?:^|\n)\.md\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(rule).toMatch(/(^|;)\s*contain:\s*paint\s*(;|$)/)
    expect(rule).toMatch(/(^|;)\s*overflow-x:\s*auto\s*(;|$)/) // what is too wide scrolls instead of being cut off
  })
})

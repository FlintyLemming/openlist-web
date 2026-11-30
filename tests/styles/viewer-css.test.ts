import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Read from disk (tests run from the project root): vitest hands CSS imports, ?raw too, back empty.
const css = ['viewer.css', 'viewer-media.css'].map((f) => readFileSync(resolve('src/styles', f), 'utf8')).join('\n')

const WHITE = /^(#fff|#ffffff|rgba\(\s*255,\s*255,\s*255,\s*[\d.]+\s*\))$/i
const CHROME_FILL = /^(#11161c|rgba\(\s*15,\s*20,\s*26,\s*0?\.\d+\s*\)|rgba\(\s*255,\s*255,\s*255,\s*[\d.]+\s*\))$/i

/**
 * Spec §6.1 tokens wherever one fits. The exceptions are the viewer's own dark chrome (spec §9.1), the same in both
 * themes: the bar #11161c, the stage rgba(15,20,26,.92), translucent white fills for its buttons, and white text on it.
 */
describe('viewer.css', () => {
  it('uses the design tokens, apart from the dark chrome the spec gives the viewer', () => {
    const bad: string[] = []
    for (const [, prop, value] of css.matchAll(/([a-z-]+)\s*:\s*([^;{}]+);/g)) {
      for (const [lit] of value!.matchAll(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi)) {
        const ok = prop === 'color' || prop === 'box-shadow' ? WHITE.test(lit) : /^background(-color)?$/.test(prop!) && CHROME_FILL.test(lit)
        if (!ok) bad.push(`${prop}: ${lit}`)
      }
    }
    expect(bad).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import { NARROW_QUERY } from '~/state/viewport'
import { readSheet as read, statements } from './sheets'

const files = { 'mobile.css': read('mobile.css'), 'touch.css': read('touch.css') }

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

  it('sets cursor: pointer on sheet and drawer scrims for iOS delegated click compatibility', () => {
    expect(files['touch.css']).toMatch(/\.sheet-scrim\s*\{[^}]*\bcursor:\s*pointer;/)
    expect(files['mobile.css']).toMatch(/\.drawer-scrim\s*\{[^}]*\bcursor:\s*pointer;/)
  })

  it('keeps safe-area bottom insets and avoids bottom bar overlap on phones', () => {
    expect(files['mobile.css']).toMatch(/\.toasts\s*\{[^}]*\btop:\s*calc\(var\(--h-top\)\s*\+\s*8px\);[^}]*\bbottom:\s*auto;/)
    expect(files['mobile.css']).toMatch(/\.up-panel\s*\{[^}]*\bbottom:\s*calc\(56px\s*\+\s*env\(safe-area-inset-bottom\)\);/)
    expect(files['mobile.css']).toMatch(/\.drawer\s*\{[^}]*\bpadding-bottom:\s*env\(safe-area-inset-bottom\);/)
    expect(files['mobile.css']).not.toMatch(/\.stat\s*\{[^}]*\boverflow:\s*hidden;/)
  })
})

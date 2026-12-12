import { describe, expect, it } from 'vitest'
import { NARROW_QUERY } from '~/state/viewport'
import { readSheet, statements } from './sheets'

/** A sheet's rules for phones only (the NARROW_QUERY block), as selector → declarations. */
const phone = (f: string) =>
  new Map(
    statements(readSheet(f))
      .filter(([p]) => p === `@media ${NARROW_QUERY}`)
      .flatMap(([, body]) => statements(body))
      .map(([sel, decl]) => [sel.replace(/\s+/g, ' '), decl.replace(/\s+/g, ' ').trim()]),
  )

describe('phone layouts of the pages (mobile audit)', () => {
  it('the share page puts its toolbar (only ⋯ on a phone) at the address row’s end, which leaves it room', () => {
    const css = phone('share.css')
    expect(css.get('.shp-tools')).toMatch(/position: absolute;.*top: 0;.*right: 0;.*height: var\(--h-addr\);/)
    expect(css.get('.fp:has(> .shp-tools) > .bar1')).toMatch(/padding-right: 50px;/) // 8px + a finger's 36px ⋯ + a gap
  })

  it('a manage toolbar’s 刷新 keeps only its icon, and a heading the menu above repeats goes to screen readers only', () => {
    const css = phone('manage.css')
    expect(css.get('.mg-bar > .sp ~ .btn')).toMatch(/width: 36px;.*font-size: 0;/)
    expect(css.get('.mg-head:not(:has(> :nth-child(2)))')).toMatch(/position: absolute;.*clip-path: inset\(50%\);/)
  })

  it('the transfer table puts the state under the name, and the status bar drops only its refresh note', () => {
    const css = phone('transfer.css')
    expect(css.get('.tt .ft-row > :nth-child(3)')).toMatch(/grid-column: 2; grid-row: 2;/)
    expect(css.get('.tt .ft-row > :nth-child(4)')).toMatch(/grid-column: 3; grid-row: 1 \/ 3;/)
    expect(css.get('.tt-auto')).toBe('display: none;')
  })

  it('prose reads at 15px and the list’s names at 14px', () => {
    expect(phone('readme.css').get('.rm-head .md, .rm-body .md')).toBe('font-size: 15px;')
    expect(phone('viewer-media.css').get('.vw-doc > .md')).toBe('font-size: 15px;')
    expect(phone('files.css').get('.ft-nm a, .fg-name')).toBe('font-size: 14px;')
  })

  it('the announcement is cut to two lines while clipped', () => {
    const rule = statements(readSheet('feedback.css')).find(([p]) => p === '.ann.clip')![1]
    expect(rule).toMatch(/-webkit-line-clamp: 2;/)
    expect(rule).toMatch(/max-height: 3\.3em;/)
  })
})

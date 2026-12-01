import { afterEach, describe, expect, it } from 'vitest'
import { NARROW_QUERY } from '~/state/viewport'
import { appSheets, asDevice, readSheet, statements } from './sheets'

const PHASE2_SHEETS = ['transfer.css', 'transfer-forms.css', 'share.css'] as const
const ALLOWED_MEDIA = new Set([NARROW_QUERY, `${NARROW_QUERY} and (pointer: coarse)`])

afterEach(() => {
  document.head.querySelectorAll('style[data-phase2-test]').forEach((el) => el.remove())
  document.body.innerHTML = ''
})

describe('Phase 2 style sheets (transfer.css, transfer-forms.css, share.css)', () => {
  it('only use NARROW_QUERY or NARROW_QUERY + pointer: coarse for @media rules', () => {
    const bad: string[] = []
    for (const f of PHASE2_SHEETS) {
      for (const [prelude] of statements(readSheet(f))) {
        if (!prelude.startsWith('@media')) continue
        const q = prelude.slice(6).trim()
        if (!ALLOWED_MEDIA.has(q)) bad.push(`${f}: @media ${q}`)
      }
    }
    expect(bad).toEqual([])
  })

  it('never hard-code colours (#, rgb, hsl) or use transform, animation, or transition', () => {
    const bad: string[] = []
    for (const f of PHASE2_SHEETS) {
      const css = readSheet(f)
      for (const [lit] of css.matchAll(/#[0-9a-f]{3,8}\b|\brgba?\([^)]*\)|\bhsla?\([^)]*\)/gi)) bad.push(`${f}: color ${lit}`)
      for (const [prop] of css.matchAll(/\b(transform|animation|transition)\s*:/gi)) bad.push(`${f}: ${prop}`)
    }
    expect(bad).toEqual([])
  })

  it('never set min-width over 300px', () => {
    const bad: string[] = []
    for (const f of PHASE2_SHEETS) {
      for (const [, val] of readSheet(f).matchAll(/\bmin-width\s*:\s*(\d+(?:\.\d+)?)px/gi)) {
        if (Number(val) > 300) bad.push(`${f}: min-width ${val}px`)
      }
    }
    expect(bad).toEqual([])
  })

  it('dialogs fill the phone viewport minus 24px via Phase 1 .scrim padding + .dlg max-width cascade', () => {
    const style = document.createElement('style')
    style.setAttribute('data-phase2-test', '')
    style.textContent = asDevice(appSheets().join('\n'), { width: 375, hover: 'none', pointer: 'coarse' })
    document.head.append(style)

    const scrim = document.createElement('div')
    scrim.className = 'scrim'
    const dlg = document.createElement('div')
    dlg.className = 'dlg'
    dlg.style.width = '560px'
    scrim.append(dlg)
    document.body.append(scrim)

    expect(getComputedStyle(scrim).paddingLeft).toBe('12px')
    expect(getComputedStyle(dlg).maxWidth).toBe('100%')
  })
})

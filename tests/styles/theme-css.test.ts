import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Read from disk (tests run from the project root): vitest hands CSS imports back empty.
const dir = resolve('src/styles')
const read = (f: string) => readFileSync(join(dir, f), 'utf8')
const tokens = read('tokens.css')

const block = (selector: string) => {
  const at = tokens.indexOf(`${selector} {`)
  const body = tokens.slice(at, tokens.indexOf('\n}', at))
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, k, v]) => [k!, v!.trim()]))
}
const light = block(':root')
const dark = { ...light, ...block('[data-theme="dark"]') }

const lum = (hex: string) => {
  const n = hex.replace('#', '')
  const full = n.length === 3 ? [...n].map((c) => c + c).join('') : n
  const ch = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!
}
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x! + 0.05) / (y! + 0.05)
}
const hex = (t: Record<string, string>, k: string) => {
  const v = t[k]
  expect(v, `--${k}`).toMatch(/^#[0-9a-f]{3}([0-9a-f]{3})?$/i)
  return v!
}

describe('dark theme contrast (spec §6.1 starting values, tuned)', () => {
  it('text tokens reach 4.5:1 on every dark surface text sits on', () => {
    const low: string[] = []
    for (const text of ['t1', 't2', 't3', 'sel-text', 'blue', 'danger', 'teal', 'ok'])
      for (const bg of ['canvas', 'panel', 'head', 'ctl', 'hover']) {
        const c = contrast(hex(dark, text), hex(dark, bg))
        if (c < 4.5) low.push(`${text} on ${bg}: ${c.toFixed(2)}`)
      }
    expect(low).toEqual([])
  })

  it('hovering or pressing a filled button never makes its white text harder to read', () => {
    for (const t of [light, dark])
      for (const [fill, states] of [['blue-fill', ['blue-hover', 'blue-active']], ['danger-fill', ['danger-hover', 'danger-active']]] as const) {
        const rest = contrast('#ffffff', hex(t, fill))
        for (const s of states) expect(contrast('#ffffff', hex(t, s)), s).toBeGreaterThanOrEqual(rest)
      }
  })

  it('the light theme keeps the spec values', () => {
    expect([light.blue, light['blue-fill'], light.danger, light['danger-fill'], light['toast-bg'], light['info-bg']]).toEqual([
      '#057feb', '#057feb', '#e5484d', '#e5484d', '#2b3542', '#eaf4fe',
    ])
  })

  it('the toast stands off a dark page; its white text and blue link read on it in both themes', () => {
    expect(contrast(hex(dark, 'toast-bg'), hex(dark, 'canvas'))).toBeGreaterThanOrEqual(1.5)
    for (const t of [light, dark]) {
      expect(contrast('#ffffff', hex(t, 'toast-bg'))).toBeGreaterThanOrEqual(4.5)
      expect(contrast(hex(t, 'toast-link'), hex(t, 'toast-bg'))).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('dialogs get an edge on a dark page (their shadow alone is invisible there)', () => {
    expect(dark['shadow-dlg']).toMatch(/^0 0 0 1px var\(--line\),/)
  })

  it("the viewer's text, Markdown and PDF panel gets the same edge on the dark stage (1.13:1 without it); light has none", () => {
    expect(dark['panel-ring']).toBe('0 0 0 1px var(--line)')
    expect(light['panel-ring']).toBe('none')
    expect(read('viewer.css')).toMatch(/\.vw-panel \{[^}]*\bbox-shadow: var\(--panel-ring\);/)
  })

  it("the avatar's white initial reads on its fill in both themes (the mockup's #5aa9f2 was 2.50:1)", () => {
    for (const t of [light, dark]) expect(contrast('#ffffff', hex(t, 'avatar'))).toBeGreaterThanOrEqual(4.5)
    expect(light.avatar).toBe(light['blue-hover']) // ruling: the spec's --blue-hover, #0470d1
    expect(read('shell.css')).toMatch(/\.topbar-avatar \{[^}]*\bbackground: var\(--avatar\);/)
  })

  it('the keyboard ring on a menu item reaches 3:1 on the highlight and on the menu in both themes (F39; the tint alone was 1.09:1)', () => {
    for (const t of [light, dark]) {
      expect(contrast(hex(t, 'blue'), hex(t, 'hover'))).toBeGreaterThanOrEqual(3)
      expect(contrast(hex(t, 'blue'), hex(t, 'canvas'))).toBeGreaterThanOrEqual(3)
      expect(contrast(hex(t, 'blue'), hex(t, 'panel'))).toBeGreaterThanOrEqual(3) // the tree splitter's focus line
    }
  })
})

describe('motion (spec §6.3)', () => {
  const all = readdirSync(dir).filter((f) => f.endsWith('.css')).map((f) => [f, read(f)] as const)

  it('reduced motion turns every animation and transition off', () => {
    const base = read('base.css')
    const at = base.indexOf('@media (prefers-reduced-motion: reduce)')
    expect(at).toBeGreaterThan(-1)
    const rules = base.slice(at)
    expect(rules).toMatch(/animation:\s*none !important/)
    expect(rules).toMatch(/transition:\s*none !important/)
  })

  it('only the spinner turns, only overlays fade (≤ 120 ms), nothing transitions, slides or scales', () => {
    const bad: string[] = []
    for (const [f, css] of all) {
      for (const [, v] of css.matchAll(/animation:\s*([^;]+);/g)) {
        const ok = /^spin\b/.test(v!) || (/^olw-fade (\d+)ms\b/.test(v!) && Number(/(\d+)ms/.exec(v!)![1]) <= 120) || v === 'none !important'
        if (!ok) bad.push(`${f}: animation ${v}`)
      }
      for (const [, v] of css.matchAll(/transition:\s*([^;]+);/g)) if (!/^none\b/.test(v!)) bad.push(`${f}: transition ${v}`)
      for (const [, name, body] of css.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?)\n\}/g)) {
        if (name === 'olw-fade' && /transform/.test(body!)) bad.push(`${f}: olw-fade moves`)
        if (name !== 'spin' && name !== 'olw-fade') bad.push(`${f}: keyframes ${name}`)
      }
    }
    expect(bad).toEqual([])
  })
})

describe('colours that follow the theme', () => {
  it('no hard-coded colours in components except the file icons (the brief grep)', () => {
    const hits: string[] = []
    const walk = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name)
        if (e.isDirectory()) walk(p)
        else if (p.endsWith('.tsx') && !p.endsWith(join('ui', 'FileIcon.tsx')) && /#[0-9a-fA-F]{6}/.test(readFileSync(p, 'utf8'))) hits.push(p)
      }
    }
    walk(resolve('src'))
    expect(hits).toEqual([])
  })

  it('style sheets name colours through tokens; the few literals left are white on fills and the brand mark', () => {
    const allowed = new Set(['#fff', '#2b95f5', '#057feb'])
    const bad: string[] = []
    for (const f of readdirSync(dir).filter((f) => f.endsWith('.css') && !['tokens.css', 'viewer.css', 'viewer-media.css'].includes(f))) {
      for (const [lit] of read(f).matchAll(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi)) if (!allowed.has(lit.toLowerCase())) bad.push(`${f}: ${lit}`)
    }
    expect(bad).toEqual([])
  })
})

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const html = readFileSync(resolve('index.html'), 'utf8')
const boot = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, s]) => s!).find((s) => s.includes('olw.theme'))

/** Runs the inline script as the page would, with this stored mode and OS preference. */
function run(stored: string | null, osDark: boolean) {
  delete document.documentElement.dataset.theme
  if (stored === null) localStorage.removeItem('olw.theme')
  else localStorage.setItem('olw.theme', stored)
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: osDark && q === '(prefers-color-scheme: dark)' }))
  new Function(boot!)()
  return document.documentElement.dataset.theme
}

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.removeItem('olw.theme')
})

describe('index.html theme bootstrap (no white flash before the app starts)', () => {
  it('sets the theme the app will use, before any style sheet or script loads', () => {
    expect(boot).toBeDefined()
    expect(run(null, true)).toBe('dark')
    expect(run(null, false)).toBe('light')
    expect(run('"system"', true)).toBe('dark')
    expect(run('"light"', true)).toBe('light')
    expect(run('"dark"', false)).toBe('dark')
    expect(run('not json', true)).toBe('dark')
  })

  it('never throws when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => new Function(boot!)()).not.toThrow()
    vi.restoreAllMocks()
  })

  it('paints the dark page colour while the style sheet is still on its way', () => {
    expect(html).toMatch(/<style>[^<]*:root\[data-theme="dark"\]\s*\{[^}]*background:\s*#1c2129/)
  })

  it('that colour is the dark --canvas of tokens.css, so the two cannot drift apart', () => {
    const tokens = readFileSync(resolve('src/styles/tokens.css'), 'utf8')
    const dark = tokens.slice(tokens.indexOf('[data-theme="dark"] {'))
    const canvas = /--canvas:\s*(#[0-9a-f]{3,8})\s*;/i.exec(dark.slice(0, dark.indexOf('\n}')))?.[1]
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? ''
    const painted = /:root\[data-theme="dark"\]\s*\{[^}]*background:\s*(#[0-9a-f]{3,8})/i.exec(style)?.[1]
    expect(canvas).toBeDefined()
    expect(painted?.toLowerCase()).toBe(canvas!.toLowerCase())
  })

  it('keeps every backend placeholder exactly once', () => {
    for (const p of ['cdn: undefined', 'base_path: undefined', 'main_color: undefined', 'Loading...', '<!-- customize head -->', '<!-- customize body -->'])
      expect([p, html.split(p).length - 1]).toEqual([p, 1])
  })
})

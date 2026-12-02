import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** A style sheet from src/styles without its comments. Read from disk (tests run from the project root): vitest hands CSS imports back empty. */
export const readSheet = (f: string) => readFileSync(resolve('src/styles', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** Every sheet in the order src/main.tsx imports them, which is the order of the cascade. */
export const appSheets = () =>
  [...readFileSync(resolve('src/main.tsx'), 'utf8').matchAll(/^import '\.\/styles\/([\w-]+\.css)'/gm)].map(([, f]) => readSheet(f!))

/** Top-level statements: [prelude, body] for rules and at-rules alike. */
export function statements(text: string): [string, string][] {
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

/** The media features the sheets ask about. */
export type Device = { hover: 'hover' | 'none'; pointer: 'fine' | 'coarse'; width: number }

/** A media query list as `d` answers it; any other feature (print, reduced motion) is off. */
export function mediaMatches(query: string, d: Device): boolean {
  return query.split(',').some((part) =>
    part
      .trim()
      .split(/\s+and\s+/)
      .every((f) => {
        const feature = /^\((hover|pointer):\s*(\w+)\)$/.exec(f.trim())
        if (feature) return d[feature[1] as 'hover' | 'pointer'] === feature[2]
        const below = /^\(width\s*<\s*(\d+(?:\.\d+)?)px\)$/.exec(f.trim())
        if (below) return d.width < Number(below[1])
        const maxW = /^\(max-width:\s*(\d+(?:\.\d+)?)px\)$/.exec(f.trim())
        return maxW ? d.width <= Number(maxW[1]) : false
      }),
  )
}

/**
 * The sheets as `d` applies them: its `@media` blocks unwrapped, the others dropped. jsdom answers every media query as a
 * wide desktop with a mouse, so this is how a test sees a touch screen or a phone; jsdom then does the cascade itself.
 */
export function asDevice(css: string, d: Device): string {
  return statements(css)
    .map(([p, body]) => (p.startsWith('@media') ? (mediaMatches(p.slice(6).trim(), d) ? body : '') : `${p} {${body}}`))
    .join('\n')
}

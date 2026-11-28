import { existsSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const dist = new URL('../dist/', import.meta.url)
const fail = (msg) => {
  console.error(`check-dist: ${msg}`)
  process.exit(1)
}

const placeholders = [
  'cdn: undefined',
  'base_path: undefined',
  'main_color: undefined',
  'Loading...',
  'https://res.oplist.org/logo/logo.svg',
  'https://res.oplist.org/logo/logo.png',
  '<!-- customize head -->',
  '<!-- customize body -->',
  'href="/manifest.json"',
]
const html = readFileSync(new URL('index.html', dist), 'utf8')
for (const p of placeholders) {
  const n = html.split(p).length - 1
  if (n !== 1) fail(`dist/index.html must contain ${JSON.stringify(p)} exactly once, found ${n}`)
}

if (/(src|href)="\.\/assets\//.test(html)) fail('dist/index.html still has static ./assets/ tags')
if (!html.includes('OPENLIST_CONFIG.cdn')) fail('dist/index.html is missing the asset loader')
console.log('check-dist: placeholders ok, loader injected, no static asset tags')

for (const d of ['assets', 'images', 'static', 'streamer']) {
  if (!existsSync(new URL(`${d}/`, dist))) fail(`dist/${d}/ is missing`)
}

const manifest = JSON.parse(readFileSync(new URL('.vite/manifest.json', dist), 'utf8'))
const seen = new Set()
const js = new Set()
const css = new Set()
const walk = (key) => {
  if (seen.has(key)) return
  seen.add(key)
  const chunk = manifest[key]
  if (!chunk) return
  js.add(chunk.file)
  for (const c of chunk.css ?? []) css.add(c)
  for (const i of chunk.imports ?? []) walk(i)
}
for (const [key, chunk] of Object.entries(manifest)) if (chunk.isEntry) walk(key)

const gz = (files) =>
  [...files].reduce((sum, f) => sum + gzipSync(readFileSync(new URL(f, dist))).length, 0)
const jsKB = gz(js) / 1024
const cssKB = gz(css) / 1024
console.log(`initial js ${jsKB.toFixed(1)} KB gz / css ${cssKB.toFixed(1)} KB gz`)
if (jsKB > 80) fail('initial JS exceeds 80 KB gzip')
if (cssKB > 20) fail('initial CSS exceeds 20 KB gzip')

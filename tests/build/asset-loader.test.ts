import { describe, it, expect } from 'vitest'
import { rewriteEntryTags } from '../../build/asset-loader'

const built = `<html><head><script>window.OPENLIST_CONFIG = { cdn: undefined, base_path: undefined, api: undefined, main_color: undefined }</script>
<script type="module" crossorigin src="./assets/index-AbC1.js"></script>
<link rel="modulepreload" crossorigin href="./assets/solid-Xy2.js">
<link rel="stylesheet" crossorigin href="./assets/index-Qw3.css">
</head><body><div id="root"></div>
<!-- customize body -->
</body></html>`

describe('rewriteEntryTags', () => {
  it('removes static entry tags', () => {
    const out = rewriteEntryTags(built)
    expect(out).not.toMatch(/<script type="module"[^>]*src=/)
    expect(out).not.toMatch(/<link rel="(modulepreload|stylesheet)"/)
  })
  it('injects a loader that prefixes assets with OPENLIST_CONFIG.cdn', () => {
    const out = rewriteEntryTags(built)
    expect(out).toContain('"assets/index-AbC1.js"')
    expect(out).toContain('"assets/solid-Xy2.js"')
    expect(out).toContain('"assets/index-Qw3.css"')
    expect(out).toContain('window.OPENLIST_CONFIG')
    expect(out.indexOf('<!-- customize body -->')).toBeGreaterThan(-1)
  })
  it('keeps the loader after the config script', () => {
    const out = rewriteEntryTags(built)
    expect(out.indexOf('OPENLIST_CONFIG = {')).toBeLessThan(out.lastIndexOf('OPENLIST_CONFIG'))
  })
})

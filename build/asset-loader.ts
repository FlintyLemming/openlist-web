import type { Plugin } from 'vite'

const SCRIPT_RE = /[ \t]*<script\b[^>]*\btype="module"[^>]*\bsrc="\.\/(assets\/[^"]+)"[^>]*><\/script>[ \t]*\n?/g
const LINK_RE = /[ \t]*<link\b[^>]*>[ \t]*\n?/g

/**
 * Remove the static entry tags Vite emits and replace them with an inline
 * loader that prefixes every asset with window.OPENLIST_CONFIG.cdn, which the
 * backend fills in at serve time.
 */
export function rewriteEntryTags(html: string): string {
  const scripts: string[] = []
  const preloads: string[] = []
  const styles: string[] = []

  let out = html.replace(SCRIPT_RE, (_m, file: string) => {
    scripts.push(file)
    return ''
  })
  out = out.replace(LINK_RE, (tag) => {
    const href = /\bhref="\.\/(assets\/[^"]+)"/.exec(tag)?.[1]
    if (!href) return tag
    if (/\brel="modulepreload"/.test(tag)) preloads.push(href)
    else if (/\brel="stylesheet"/.test(tag)) styles.push(href)
    else return tag
    return ''
  })

  const loader = `<script>
(function () {
  var b = (window.OPENLIST_CONFIG && window.OPENLIST_CONFIG.cdn) || ''
  function add(tag, attrs) {
    var el = document.createElement(tag)
    for (var k in attrs) el.setAttribute(k, attrs[k])
    document.head.appendChild(el)
  }
  ;${JSON.stringify(styles)}.forEach(function (f) { add('link', { rel: 'stylesheet', crossorigin: '', href: b + '/' + f }) })
  ;${JSON.stringify(preloads)}.forEach(function (f) { add('link', { rel: 'modulepreload', crossorigin: '', href: b + '/' + f }) })
  ;${JSON.stringify(scripts)}.forEach(function (f) { add('script', { type: 'module', crossorigin: '', src: b + '/' + f }) })
})()
</script>
`
  return out.replace('</body>', () => loader + '</body>')
}

export function assetLoader(): Plugin {
  return {
    name: 'openlist-asset-loader',
    apply: 'build',
    transformIndexHtml: { order: 'post', handler: rewriteEntryTags },
  }
}

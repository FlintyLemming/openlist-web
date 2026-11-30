import { createMemo, createResource, Show } from 'solid-js'
import { Spinner } from './Feedback'

type Libs = { parse: (src: string) => string; sanitize: (html: string) => string }
let libs: Promise<Libs> | undefined

/**
 * Whoever can upload a .md writes its HTML. Nothing in it may restyle the app (`<style>`, `style=""`) or pass for part
 * of it (a form with a password field over the page); `.md` also contains paint, so fixed-position boxes stay inside.
 */
const PURIFY = { FORBID_TAGS: ['style', 'form', 'input', 'button', 'select', 'textarea'], FORBID_ATTR: ['style'] }

// marked and DOMPurify are loaded on first use so they stay out of the initial bundle.
function loadLibs(): Promise<Libs> {
  if (libs) return libs
  const p = (libs = Promise.all([import('marked'), import('dompurify')]).then(([{ Marked }, { default: DOMPurify }]) => {
    // Task-list boxes as marks: they would be <input>s, which are not allowed.
    const md = new Marked({ renderer: { checkbox: ({ checked }) => (checked ? '☑ ' : '☐ ') } })
    DOMPurify.addHook('afterSanitizeAttributes', (node) => {
      if (node.tagName === 'A' && node.getAttribute('href')) {
        node.setAttribute('target', '_blank')
        node.setAttribute('rel', 'noopener noreferrer')
      }
    })
    return {
      parse: (src) => md.parse(src, { async: false }) as string,
      sanitize: (html) => DOMPurify.sanitize(html, PURIFY),
    }
  }))
  // Do not cache a failure: a later mount may retry after a transient chunk error.
  p.catch(() => {
    if (libs === p) libs = undefined
  })
  return p
}

/** Renders sanitized Markdown. Falls back to plain text if the libraries fail to load. */
export function Markdown(props: { source: string }) {
  const [lib] = createResource(loadLibs)
  const html = createMemo(() => {
    const l = lib.state === 'ready' ? lib() : undefined
    return l ? l.sanitize(l.parse(props.source)) : ''
  })
  return (
    <Show when={!lib.error} fallback={<pre class="md">{props.source}</pre>}>
      <Show when={lib()} fallback={<Spinner />}>
        <div class="md" innerHTML={html()} />
      </Show>
    </Show>
  )
}

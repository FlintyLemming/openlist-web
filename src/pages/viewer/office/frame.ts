import { webPage, type OfficeKind } from '../kind'

/**
 * Documents come from strangers, and the libraries that draw them put their links and markup into the page. They draw
 * into this frame, filled by our code outside (`allow-same-origin`). Its own policy lets nothing in it run (scripts,
 * `onclick=`, `javascript:` links) and nothing load from elsewhere (pictures that report who opened the document).
 * Links to other sites open in a tab of their own; the base keeps `#…` links in the document, which would otherwise
 * load this site into the frame.
 */
export const DOC_PAGE =
  '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; ' +
  "img-src blob: data:; media-src blob: data:; font-src blob: data:; style-src 'unsafe-inline'\">" +
  '<meta name="referrer" content="no-referrer"><base href="about:srcdoc"></head><body></body></html>'

/**
 * Without `allow-scripts` as a second lock. Slides have to do with the policy alone: a browser draws no canvas (their
 * charts) in a frame whose scripts are switched off by the sandbox.
 */
export const docSandbox = (kind: OfficeKind | null): string =>
  `allow-same-origin allow-popups allow-popups-to-escape-sandbox${kind === 'slides' ? ' allow-scripts' : ''}`

const XLINK = 'http://www.w3.org/1999/xlink'

/** A link keeps its address only when it is a place in the document (`#…`), a web page or a mail address. */
function cleanLink(a: Element): void {
  const href = (a.getAttribute('href') ?? a.getAttributeNS(XLINK, 'href') ?? '').trim()
  if (href.startsWith('#')) return void a.removeAttribute('target')
  if (href && (/^mailto:/i.test(href) || (/^https?:/i.test(href) && webPage(href)))) {
    // Only on a change: the observer below sees our own writes too.
    if (a.getAttribute('target') !== '_blank') a.setAttribute('target', '_blank')
    if (a.getAttribute('rel') !== 'noopener noreferrer') a.setAttribute('rel', 'noopener noreferrer')
    return
  }
  a.removeAttribute('href')
  a.removeAttributeNS(XLINK, 'href')
}

/**
 * Keeps the links under `root` harmless as they are drawn (slides are drawn while scrolling), and drops frames: a tab
 * opened from here is outside the sandbox, so a `javascript:` address must never get that far.
 */
export function guardLinks(root: Element): () => void {
  const clean = (n: Element) => {
    if (n.matches('iframe, object, embed')) return n.remove()
    if (n.localName === 'a') cleanLink(n)
    for (const f of n.querySelectorAll('iframe, object, embed')) f.remove()
    for (const a of n.querySelectorAll('a')) cleanLink(a)
  }
  const mo = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'attributes') clean(m.target as Element)
      else for (const n of m.addedNodes) if (n.nodeType === Node.ELEMENT_NODE) clean(n as Element)
    }
  })
  mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'xlink:href'] })
  clean(root)
  return () => mo.disconnect()
}

/**
 * Turns SVG pictures under `root` that are `blob:` addresses into `data:` ones as they are drawn. A `blob:` address
 * belongs to this site: opened in a tab of its own ("open image in new tab"), an SVG would run its scripts as this site.
 */
export function detachSvg(root: Element): () => void {
  const swap = async (el: Element, attr: string) => {
    const url = el.getAttribute(attr)
    if (!url?.startsWith('blob:')) return
    try {
      const b = await (await fetch(url)).blob()
      if (!/svg|xml|html/i.test(b.type) || el.getAttribute(attr) !== url) return
      el.setAttribute(attr, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(await b.text())}`)
    } catch {
      // Given back meanwhile: nothing left to open.
    }
  }
  const each = (n: Element) => {
    for (const el of [n, ...n.querySelectorAll('img, image')]) {
      if (el.localName === 'img') void swap(el, 'src')
      else if (el.localName === 'image') for (const a of ['href', 'xlink:href']) void swap(el, a)
    }
  }
  const mo = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'attributes') each(m.target as Element)
      else for (const n of m.addedNodes) if (n.nodeType === Node.ELEMENT_NODE) each(n as Element)
    }
  })
  mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'href', 'xlink:href'] })
  each(root)
  return () => mo.disconnect()
}

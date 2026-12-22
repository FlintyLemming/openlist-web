import { renderAsync } from 'docx-preview'
import { checkUnpacked } from './zip'

const CSS = `
body { margin: 0; background: #8a8f98; }
/* As wide as its pages: centred pages wider than the wrapper would lose their left edge. */
.docx-wrapper { background: none !important; padding: 16px !important; box-sizing: border-box; width: max-content; min-width: 100%; }
.docx-wrapper > section.docx { margin-bottom: 16px !important; }
@media (max-width: 640px) { .docx-wrapper { padding: 8px !important; } }`

/** Draws a DOCX into the frame's document, page by page; pages wider than the frame are scaled down to fit. */
export async function drawWord(bytes: ArrayBuffer, doc: Document): Promise<() => void> {
  checkUnpacked(bytes)
  const own = doc.createElement('style')
  own.textContent = CSS
  const styles = doc.createElement('div')
  const body = doc.createElement('div')
  doc.head.append(own)
  doc.body.append(styles, body)
  // altChunk embeds a web page of the author's choice: never. Pictures as data: addresses,
  // since a blob: one belongs to this site (see detachSvg).
  await renderAsync(bytes, body, styles, { renderAltChunks: false, useBase64URL: true, renderComments: false, ignoreLastRenderedPageBreak: false })
  const wrap = body.querySelector<HTMLElement>('.docx-wrapper')
  const fit = () => {
    if (!wrap) return
    wrap.style.setProperty('zoom', '1')
    const need = wrap.scrollWidth
    const have = doc.documentElement.clientWidth
    if (need > have && have > 0) wrap.style.setProperty('zoom', String(have / need))
  }
  fit()
  let width = doc.documentElement.clientWidth
  const ro = new ResizeObserver(() => {
    if (doc.documentElement.clientWidth === width) return
    width = doc.documentElement.clientWidth
    fit()
  })
  ro.observe(doc.documentElement)
  return () => ro.disconnect()
}

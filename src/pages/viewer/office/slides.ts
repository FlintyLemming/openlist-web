import { PptxViewer, RECOMMENDED_ZIP_LIMITS } from '@aiden0z/pptx-renderer'
import { detachSvg } from './frame'

const CSS = `
html, body { height: 100%; margin: 0; background: #8a8f98; }
.scroll { height: 100%; overflow: auto; padding: 16px; box-sizing: border-box; }
/* Charts are pictures here: their tooltips would put names from the file into the page as markup. */
[_echarts_instance_] { pointer-events: none; }
@media (max-width: 640px) { .scroll { padding: 8px; } }`

/** Draws a PPTX into the frame's document as a list of slides, each one when it scrolls into view. */
export async function drawSlides(bytes: ArrayBuffer, doc: Document, signal: AbortSignal): Promise<() => void> {
  const own = doc.createElement('style')
  own.textContent = CSS
  // Made by our own document and moved into the frame: the library only takes a scroll container of its own window.
  const scroll = document.createElement('div')
  scroll.className = 'scroll'
  const list = document.createElement('div')
  scroll.append(list)
  doc.head.append(own)
  doc.body.append(scroll)
  const undo = detachSvg(list)
  // The library loads the deck's own fonts into our document; the slides are in the frame's, which needs them too.
  const had = new Set(document.fonts)
  const lent = new Set<FontFace>()
  const lend = () => {
    for (const f of document.fonts) {
      if (had.has(f) || lent.has(f)) continue
      lent.add(f)
      try {
        doc.fonts.add(f)
      } catch {
        // A browser that keeps fonts to one document: the slide shows in a stand-in font.
      }
    }
  }
  const viewer = await PptxViewer.open(bytes, list, {
    zipLimits: RECOMMENDED_ZIP_LIMITS,
    lazySlides: true,
    lazyMedia: true,
    scrollContainer: scroll,
    pdfjs: false,
    externalMedia: 'block', // it would be fetched by our page, telling the author who opened the deck
    onSlideRendered: lend,
    listOptions: { windowed: true, initialSlides: 4, batchSize: 4 },
    signal,
  })
  lend()
  return () => {
    undo()
    viewer.destroy()
  }
}

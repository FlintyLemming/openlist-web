import type { ViewCtx } from './context'
import { TextView } from './TextView'

/**
 * The page as an address of its own. Not `srcdoc`: there the page could read this site's address (`document.baseURI`),
 * which may carry a share's or folder's password, and its `#…` links would load this site into the frame. Not `blob:`
 * either: such an address belongs to this site, and opened in a tab of its own it would run as this site. A `data:`
 * page belongs to nobody wherever it is opened. The byte order mark outranks whatever charset the page declares.
 */
export const pageUrl = (html: string): string =>
  `data:text/html;charset=utf-8,${encodeURIComponent(`\ufeff${html.replace(/[\ud800-\udfff]/gu, '\ufffd')}`)}`

/**
 * A web page rendered, with its source one click away. The page is a stranger's: the sandbox (never with
 * `allow-same-origin`) keeps its scripts, which do run, away from the token, the storage and the page around it.
 */
export function HtmlView(props: { ctx: ViewCtx }) {
  return (
    <TextView
      ctx={props.ctx}
      page
      render={(text) => (
        <iframe
          class="vw-frame vw-html"
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          referrerpolicy="no-referrer"
          src={pageUrl(text)}
          title={props.ctx.data.name}
        />
      )}
    />
  )
}

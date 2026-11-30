import { Markdown } from '~/ui/Markdown'
import type { ViewCtx } from './context'
import { TextView } from './TextView'

/** Markdown rendered (marked + DOMPurify); with the write permission 编辑 switches to the text editor (spec §9.2). */
export function MarkdownView(props: { ctx: ViewCtx }) {
  return <TextView ctx={props.ctx} render={(text) => <Markdown source={text} />} />
}

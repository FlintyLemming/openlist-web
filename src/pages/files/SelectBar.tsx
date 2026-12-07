import { onCleanup } from 'solid-js'
import type { Obj } from '~/api/types'
import { t } from '~/i18n'
import { selSummary } from '~/lib/selection'
import { dispatchSel, sel, selectedObjs, visibleOrder } from '~/state/selection'
import { Button, IconButton } from '~/ui/Button'
import { returnFocus } from '~/ui/focus'
import { openSheet } from '~/ui/Menu'
import { buildCtx, contextMenu } from './menus'
import { Selection } from './StatusBar'

/**
 * Touch multi-select (spec §8.4: 长按菜单改成底部操作面板): replaces the status bar while the mode is on. 更多 opens the
 * item menu for the selection as a bottom sheet; × ends the mode.
 */
export function SelectBar(props: { open: (o: Obj) => void }) {
  let bar!: HTMLDivElement
  const more = (e: MouseEvent) => {
    const items = contextMenu(buildCtx(props.open))
    if (items.length) openSheet(items, t('tool.more'), e.currentTarget as HTMLElement)
  }
  // As on the toolbar, a press keeps focus on the list (a touch laptop's keyboard keeps working after 更多 → 删除).
  const keepFocus = (e: MouseEvent) => e.preventDefault()
  // The bar goes when the selection empties; a button of it that had focus (reached with Tab) hands it to the list.
  onCleanup(() => {
    if (bar.contains(document.activeElement)) returnFocus(null)
  })
  const all = () => selSummary(sel().selected, visibleOrder()).all
  return (
    <div ref={bar} class="selbar" role="toolbar" aria-label={t('files.toolbar')}>
      <span class="selbar-count">
        <Selection objs={selectedObjs()} />
      </span>
      <Button onMouseDown={keepFocus} onClick={() => dispatchSel({ t: all() ? 'clear' : 'all' })}>
        {all() ? t('act.deselectAll') : t('act.selectAll')}
      </Button>
      <Button icon="more" aria-haspopup="menu" onMouseDown={keepFocus} onClick={more}>
        {t('tool.more')}
      </Button>
      <IconButton icon="close" variant="ghost" label={t('common.cancel')} onMouseDown={keepFocus} onClick={() => dispatchSel({ t: 'clear' })} />
    </div>
  )
}

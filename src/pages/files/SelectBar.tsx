import type { Obj } from '~/api/types'
import { t } from '~/i18n'
import { dispatchSel, selectedObjs } from '~/state/selection'
import { Button, IconButton } from '~/ui/Button'
import { openSheet } from '~/ui/Menu'
import { buildCtx, contextMenu } from './menus'
import { Selection } from './StatusBar'

/**
 * Touch multi-select (spec §8.4: 长按菜单改成底部操作面板): replaces the status bar while the mode is on. 更多 opens the
 * item menu for the selection as a bottom sheet; × ends the mode.
 */
export function SelectBar(props: { open: (o: Obj) => void }) {
  const more = (e: MouseEvent) => {
    const items = contextMenu(buildCtx(props.open))
    if (items.length) openSheet(items, t('tool.more'), e.currentTarget as HTMLElement)
  }
  return (
    <div class="selbar" role="toolbar" aria-label={t('files.toolbar')}>
      <span class="selbar-count">
        <Selection objs={selectedObjs()} />
      </span>
      <Button onClick={() => dispatchSel({ t: 'all' })}>{t('act.selectAll')}</Button>
      <Button icon="more" aria-haspopup="menu" onClick={more}>
        {t('tool.more')}
      </Button>
      <IconButton icon="close" variant="ghost" label={t('common.cancel')} onClick={() => dispatchSel({ t: 'clear' })} />
    </div>
  )
}

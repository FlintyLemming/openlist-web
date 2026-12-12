import { createEffect, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js'
import type { Obj } from '~/api/types'
import { locale, t, type DictKey } from '~/i18n'
import { prefs, setPref } from '~/state/prefs'
import { selectedObjs } from '~/state/selection'
import { narrow } from '~/state/viewport'
import { Button, IconButton } from '~/ui/Button'
import { Segmented } from '~/ui/Segmented'
import { openMenuFrom, openSheet, type MenuItem } from '~/ui/Menu'
import type { IconName } from '~/ui/Icon'
import { actionById, runAction, type ActionId } from './actions'
import { buildCtx, menuItems, uploadMenu, viewItems } from './menus'
import { setTouchSelecting } from './touch'

interface Tool {
  id: ActionId
  label: DictKey
  icon: IconName
}

/** Buttons between the separator and 更多, in the order they overflow into it (last first). */
const MAIN: Tool[] = [
  { id: 'download', label: 'act.download', icon: 'download' },
  { id: 'rename', label: 'act.rename', icon: 'edit' },
  { id: 'copyTo', label: 'tool.copyTo', icon: 'copy' },
  { id: 'moveTo', label: 'tool.moveTo', icon: 'move' },
  { id: 'delete', label: 'act.delete', icon: 'delete' },
  { id: 'share', label: 'act.share', icon: 'share' },
]
const MORE: ActionId[] = ['decompress', 'batchRename', 'copyLink', 'removeEmptyDirs', 'details']
const FOLDER_LEVEL = new Set<ActionId>(['mkdir', 'newFile', 'upload', 'uploadFolder', 'offlineDownload', 'paste', 'removeEmptyDirs', 'refresh', 'selectAll'])
/** Also in the phone's ⋯ sheet, which has no blank-area menu and no address-row 刷新 to fall back on. */
const SHEET_FOLDER: ActionId[] = ['selectAll', 'paste', 'refresh']
const GAP = 6

/** Non-empty groups, one separator between neighbours. */
const groups = (...gs: MenuItem[][]): MenuItem[] => gs.filter((g) => g.length).flatMap((g, i) => (i ? [{ separator: true } as const, ...g] : g))

/**
 * The file page toolbar (spec §8.1): permissions decide what exists, the selection decides what is live. On a phone
 * (spec §15) only 上传, 新增 and ⋯ stay; ⋯ opens everything else as a bottom sheet.
 */
export function Toolbar(props: { open: (o: Obj) => void }) {
  const ctxFor = (id: ActionId) => buildCtx(props.open, FOLDER_LEVEL.has(id) ? 'blank' : undefined)
  const visible = (id: ActionId) => actionById(id).perm(ctxFor(id))
  const live = (id: ActionId) => actionById(id).when(ctxFor(id))
  const run = (id: ActionId) => void runAction(id, ctxFor(id))
  const isLive = (id: ActionId) => (id === 'download' ? live('download') || live('packageDownload') : live(id))
  const runTool = (id: ActionId) => run(id === 'download' ? (live('download') ? 'download' : 'packageDownload') : id)
  const keepFocus = (e: MouseEvent) => e.preventDefault() // the list keeps focus (and the selection keys) while the mouse works the bar

  const showUpload = () => visible('upload')
  const showNew = () => visible('mkdir') || visible('newFile') || visible('offlineDownload')
  const main = () => MAIN.filter((m) => visible(m.id))

  // Overflow: buttons that do not fit move into 更多 from the right.
  let bar!: HTMLDivElement
  const [hidden, setHidden] = createSignal(0)
  const widths = new Map<string, number>()
  const measure = () => {
    if (!bar || bar.clientWidth === 0) return // not laid out (hidden tab)
    const kids = [...bar.children].filter((el): el is HTMLElement => el instanceof HTMLElement && !el.classList.contains('sp'))
    let fixed = 0
    let shown = 0
    for (const el of kids) {
      const tid = el.dataset.tid
      if (tid) {
        widths.set(tid, el.offsetWidth)
        shown++
      } else {
        fixed += el.offsetWidth
      }
    }
    const items = main()
    const avail = bar.clientWidth - 20 // 10px padding each side
    const fixedCount = kids.length - shown
    let n = 0
    for (; n < items.length; n++) {
      const rest = items.slice(0, items.length - n)
      if (rest.some((m) => !widths.has(m.id))) break // not measured yet: stay as is until all were shown once
      const w = rest.reduce((s, m) => s + widths.get(m.id)!, 0)
      if (fixed + w + GAP * (fixedCount + rest.length - 1) <= avail) break
    }
    setHidden(Math.min(n, items.length))
  }
  const remeasure = () => {
    widths.clear()
    setHidden(0)
    queueMicrotask(measure)
  }
  onMount(() => {
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(bar)
    onCleanup(() => ro?.disconnect())
  })
  // New labels (language) or a different set of buttons (permissions) change the widths.
  createEffect(on([locale, () => main().map((m) => m.id).join(), narrow], remeasure))

  const shownMain = () => main().slice(0, main().length - hidden())
  const overflow = () => main().slice(main().length - hidden()).map((m) => m.id)

  const item = (id: ActionId): MenuItem => {
    const a = actionById(id)
    const tool = MAIN.find((m) => m.id === id)
    return {
      id, label: tool ? t(tool.label) : t(a.label), icon: a.icon, disabled: !isLive(id), danger: id === 'delete',
      onSelect: () => runTool(id),
    }
  }
  const moreMenu = (e: MouseEvent) => openMenuFrom(e, [...overflow(), ...MORE.filter(visible)].map(item))
  // 全选 on a phone enters multi-select (spec §8.4), so the next tap toggles an item instead of opening it.
  const sheetItem = (id: ActionId): MenuItem => {
    const it = item(id)
    if (id !== 'selectAll' || 'separator' in it) return it
    return {
      ...it,
      onSelect: () => {
        it.onSelect()
        setTouchSelecting(selectedObjs().length > 0) // an empty folder selects nothing: no mode
      },
    }
  }
  const openToolbarMenu = (e: MouseEvent, items: MenuItem[], label: string) =>
    narrow() ? openSheet(items, label, e.currentTarget as HTMLElement) : openMenuFrom(e, items)
  const sheet = (e: MouseEvent) => {
    const hasSel = selectedObjs().length > 0
    const folderIds: ActionId[] = ['refresh', 'selectAll', 'paste', 'removeEmptyDirs']
    const items = hasSel
      ? groups(main().map((m) => item(m.id)), MORE.filter(visible).map(item), SHEET_FOLDER.filter(visible).map(sheetItem), viewItems({ dates: false, rows: false }))
      : groups(viewItems({ dates: false, rows: false }), folderIds.filter((id) => visible(id) && isLive(id)).map(sheetItem))
    openSheet(items, t('tool.more'), e.currentTarget as HTMLElement)
  }
  const hasMore = () => overflow().length > 0 || MORE.some(visible)

  return (
    <div ref={bar} class="bar2" role="toolbar" aria-label={t('files.toolbar')}>
      {/* Greyed, not hidden, while the folder is still unknown (a fresh load resolving its address). */}
      <Show when={showUpload()}>
        <Button
          variant="primary"
          icon="upload"
          caret
          aria-haspopup="menu"
          disabled={!live('upload')}
          onMouseDown={keepFocus}
          onClick={(e) => openToolbarMenu(e, uploadMenu(buildCtx(props.open, 'blank')), t('tool.upload'))}
        >
          {t('tool.upload')}
        </Button>
      </Show>
      <Show when={showNew()}>
        <Button
          icon="plus"
          caret
          aria-haspopup="menu"
          disabled={!live('mkdir') && !live('newFile') && !live('offlineDownload')}
          onMouseDown={keepFocus}
          onClick={(e) => openToolbarMenu(e, menuItems(['mkdir', 'newFile', 'offlineDownload'], buildCtx(props.open, 'blank'), true), t('tool.new'))}
        >
          {t('tool.new')}
        </Button>
      </Show>
      <Show when={(showUpload() || showNew()) && !narrow()}>
        <span class="vsep" />
      </Show>
      <Show
        when={!narrow()}
        fallback={
          <>
            <span class="sp" />
            <IconButton icon="more" label={t('tool.more')} aria-haspopup="menu" onMouseDown={keepFocus} onClick={sheet} />
          </>
        }
      >
        <For each={shownMain()}>
          {(m) => (
            <Button data-tid={m.id} icon={m.icon} disabled={!isLive(m.id)} onMouseDown={keepFocus} onClick={() => runTool(m.id)}>
              {t(m.label)}
            </Button>
          )}
        </For>
        <Show when={hasMore()}>
          <Button caret aria-haspopup="menu" onMouseDown={keepFocus} onClick={moreMenu}>
            {t('tool.more')}
          </Button>
        </Show>
        <span class="sp" />
        <Segmented
          label={t('tool.view')}
          value={prefs.view}
          items={[
            { value: 'list', icon: 'list', title: t('view.list') },
            { value: 'grid', icon: 'grid', title: t('view.grid') },
          ]}
          onChange={(v) => setPref('view', v)}
        />
        <IconButton icon="gear" label={t('tool.view_opts')} aria-haspopup="menu" onMouseDown={keepFocus} onClick={(e) => openMenuFrom(e, viewItems())} />
      </Show>
    </div>
  )
}

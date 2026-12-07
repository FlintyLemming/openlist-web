import { createEffect, createSelector, createSignal, createUniqueId, For, onCleanup, Show, type JSX } from 'solid-js'
import { t } from '~/i18n'
import { fileKind } from '~/lib/filetype'
import { narrow } from '~/state/viewport'
import { FileIcon } from '~/ui/FileIcon'
import { VirtualList, type VirtualListApi } from '~/ui/VirtualList'
import { touchSelecting } from './touch'
import { createViewEvents, observeNearEnd, type FileViewProps } from './view'

const TILE_W = 120
const GAP = 8
const PAD = 12
/** Two lines of label (2×17px) plus its 6px top margin. */
const LABEL_H = 40
/** Fallback row height before the container width is measured. */
const DEFAULT_ROW_H = 140

/** Thumbnail view (spec §8.3): full-width responsive grid (3 columns on narrow screens), virtualized by row. */
export function FileGrid(props: FileViewProps) {
  let root!: HTMLDivElement
  let box!: HTMLDivElement
  let body: HTMLElement | undefined
  let vl: VirtualListApi | undefined
  const uid = createUniqueId()
  const ev = createViewEvents(props, () => root, '.fg-tile')
  const isCursor = createSelector(() => props.sel.cursor)
  const [width, setWidth] = createSignal(0)
  const cols = () => {
    const w = width()
    if (narrow() || w < 768) return 3
    return Math.max(3, Math.floor((w - 2 * PAD + GAP) / (TILE_W + GAP)))
  }
  const rowHeight = () => {
    const w = width()
    if (w <= 0) return DEFAULT_ROW_H
    const c = cols()
    const tileW = Math.max(60, (w - 2 * PAD - GAP * (c - 1)) / c)
    const padX = narrow() ? 8 : 12
    const padY = narrow() ? 10 : 12
    const thumbH = Math.max(40, ((tileW - padX) * 3) / 4)
    return Math.ceil(thumbH + LABEL_H + padY) + GAP
  }
  const rows = () => Math.ceil(props.objs.length / cols())
  const rowItems = (r: number) => {
    const c = cols()
    const from = r * c
    return Array.from({ length: Math.max(0, Math.min(props.objs.length, from + c) - from) }, (_, k) => from + k)
  }

  const Tile = (p: { i: number }) => {
    const o = () => props.objs[p.i]!
    const selected = () => props.sel.selected.has(o().name)
    // Remember which thumbnail failed so the slot falls back to the icon (and recovers when reused).
    const [broken, setBroken] = createSignal('')
    const on = ev.itemEvents(o)
    const check = ev.checkEvents(o)
    return (
      <div
        id={`${uid}-${p.i}`}
        class="fg-tile"
        classList={{ sel: selected(), cur: isCursor(o().name) }}
        role="gridcell"
        aria-selected={selected()}
        title={o().name}
        onPointerDown={on.onPointerDown}
        onMouseDown={on.onMouseDown}
        onClick={on.onClick}
        onDblClick={on.onDblClick}
        onContextMenu={on.onContextMenu}
      >
        {/* The corner around the box: a touch there toggles (a larger target than the box itself). */}
        <span class="fg-ck">
          <input type="checkbox" class="ck" tabindex="-1" aria-hidden="true" checked={selected()} onClick={check.onClick} onDblClick={check.onDblClick} />
        </span>
        <div class="fg-thumb">
          <Show when={o().thumb && broken() !== o().thumb} fallback={<FileIcon kind={fileKind(o())} size={48} />}>
            <img src={o().thumb} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" draggable={false} onError={() => setBroken(o().thumb)} />
          </Show>
        </div>
        <a class="fg-name" href={props.hrefOf(o())} tabindex="-1" draggable={false}>
          {o().name}
        </a>
      </div>
    )
  }

  const end = (<div class="fv-end" />) as HTMLDivElement
  createEffect(() => {
    const cb = props.onNearEnd
    if (!cb) return
    void props.objs // re-observe on every change so the next report is fresh, never a stale "still near"
    onCleanup(observeNearEnd(box.querySelector('.fg-body')!, end, 5 * rowHeight(), cb))
  })

  const cursorAt = () => ev.indexOf(props.sel.cursor)
  const mounted = (api: VirtualListApi) => {
    vl = api
    body = box.querySelector<HTMLElement>('.fg-body')!
    const measure = () => setWidth(body!.clientWidth)
    measure()
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure)
      ro.observe(body)
      onCleanup(() => ro.disconnect())
    }
    const reveal = (i: number) => i >= 0 && vl?.scrollToIndex(Math.floor(i / cols()))
    reveal(cursorAt())
    props.ref?.({
      reveal: (name) => reveal(ev.indexOf(name)),
      metrics: () => ({ cols: cols(), page: cols() * Math.max(1, Math.floor(body!.clientHeight / rowHeight()) - 1) }),
      focus: ev.focus,
    })
  }

  // The grid is the rows of tiles; the folder's header text, the readme and 加载更多 sit beside it (see FileTable).
  const grid = (rowsEl: JSX.Element) => (
    <div
      ref={root}
      class="fg"
      classList={{ kbd: ev.kbd(), 'has-cur': cursorAt() >= 0, selecting: touchSelecting() }}
      role="grid"
      aria-label={t('files.list')}
      aria-multiselectable="true"
      aria-rowcount={rows()}
      aria-activedescendant={cursorAt() >= 0 ? `${uid}-${cursorAt()}` : undefined}
      tabindex="0"
      style={{ '--fg-cols': String(cols()), '--fg-rh': `${rowHeight()}px` }}
      onKeyDown={ev.gridEvents.onKeyDown}
      onFocus={ev.gridEvents.onFocus}
    >
      {rowsEl}
    </div>
  )
  return (
    <div
      ref={box}
      class="fv"
      tabindex="-1"
      onFocus={ev.areaEvents.onFocus}
      onPointerDown={ev.areaEvents.onPointerDown}
      onMouseDown={ev.areaEvents.onMouseDown}
      onClick={ev.areaEvents.onClick}
      onContextMenu={ev.areaEvents.onContextMenu}
    >
      <div class="fg-bar">
        <label class="fg-bar-lbl" classList={{ disabled: !ev.summary().total }} onMouseDown={ev.masterCheckEvents.onMouseDown}>
          <input ref={ev.masterRef()} type="checkbox" class="ck" onClick={ev.masterCheckEvents.onClick} onDblClick={ev.masterCheckEvents.onDblClick} />
          <span>{t(ev.summary().all ? 'act.deselectAll' : 'act.selectAll')}</span>
        </label>
        <Show when={ev.summary().selected > 0}>
          <span class="fg-bar-cnt">{ev.summary().selected} / {ev.summary().total}</span>
        </Show>
      </div>
      <VirtualList
        class="fg-body"
        count={rows()}
        rowHeight={rowHeight()}
        before={props.before}
        wrap={grid}
        after={
          <>
            {end}
            {props.after}
          </>
        }
        renderRow={(r) => (
          <div class="fg-row" role="row" aria-rowindex={r + 1}>
            <For each={rowItems(r)}>{(i) => <Tile i={i} />}</For>
          </div>
        )}
        ref={mounted}
      />
    </div>
  )
}

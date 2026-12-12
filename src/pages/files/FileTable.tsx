import { createEffect, createSelector, createSignal, createUniqueId, onCleanup, Show, type JSX } from 'solid-js'
import type { Obj } from '~/api/types'
import { t, type DictKey } from '~/i18n'
import { fileKind, typeLabel } from '~/lib/filetype'
import { formatDate, formatShortDate, formatSize } from '~/lib/format'
import { basename } from '~/lib/path'
import { nextSort, type SortKey, type SortState } from '~/lib/sort'
import { COL_MAX, COL_MIN, prefs, setPref, type Prefs } from '~/state/prefs'
import { narrow } from '~/state/viewport'
import { FileIcon } from '~/ui/FileIcon'
import { openMenu } from '~/ui/Menu'
import { VirtualList, type VirtualListApi } from '~/ui/VirtualList'
import { isCoarsePointer, touchSelecting } from './touch'
import { createViewEvents, observeNearEnd, type FileViewProps } from './view'

type Col = keyof Prefs['colWidths']
const HEAD_H = 28
const NARROW_HEAD_H = 32
const CHECK_W = 32
const NARROW_CHECK_W = 40
const NARROW_ROW_MIN = 36
const NAME_MIN = 120
const WHERE_W = 220
/** The phone's size column: a width set on a desktop (up to 480px) must not push the names off a phone. */
const NARROW_SIZE_W = 84
/** The phone's column when it shows a short date (`12-11 22:17`, `2025-12-11`) or the type instead of the size. */
const NARROW_META_W = 96
const LABEL: Record<SortKey, DictKey> = {
  name: 'col.name',
  size: 'col.size',
  type: 'col.type',
  modified: 'col.modified',
  created: 'col.created',
}

const label = (o: Obj) => typeLabel(o, (k) => t(k as DictKey))

/**
 * Details view (spec §8.3): Synology columns, sortable and resizable headers, virtualized rows. A phone keeps only the
 * check box, the name and one more column (spec §15): the size, or whatever the list is sorted by (date or type), so the
 * order can be seen.
 */
export function FileTable(props: FileViewProps) {
  let root!: HTMLDivElement
  let box!: HTMLDivElement
  let vl: VirtualListApi | undefined
  const uid = createUniqueId()
  const ev = createViewEvents(props, () => root, '.ft-row')
  const isCursor = createSelector(() => props.sel.cursor)
  const rh = () => (narrow() || isCoarsePointer() ? Math.max(prefs.rowHeight, NARROW_ROW_MIN) : prefs.rowHeight)

  const wide = () => !narrow()
  const checkW = () => (wide() ? CHECK_W : NARROW_CHECK_W)
  const headH = () => (wide() ? HEAD_H : NARROW_HEAD_H)
  // Search hits have no dates, so their view swaps the date columns for the location (not on a phone, where the names
  // keep their path below the searched folder instead).
  const where = () => (wide() ? props.where : undefined)
  const cols = (): Col[] =>
    !wide() ? [narrowCol()] : props.where ? ['size', 'type'] : prefs.showCreated ? ['size', 'type', 'modified', 'created'] : ['size', 'type', 'modified']
  const [drag, setDrag] = createSignal<{ col: Col; w: number } | null>(null)
  const width = (c: Col) =>
    !wide() ? (c === 'size' ? NARROW_SIZE_W : NARROW_META_W) : drag()?.col === c ? drag()!.w : prefs.colWidths[c]
  const tracks = () => `${checkW()}px minmax(${NAME_MIN}px, 1fr) ${where() ? `${WHERE_W}px ` : ''}${cols().map((c) => `${width(c)}px`).join(' ')}`
  const minWidth = () => checkW() + NAME_MIN + (where() ? WHERE_W : 0) + cols().reduce((s, c) => s + width(c), 0)

  const startResize = (c: Col, e: PointerEvent & { currentTarget: HTMLElement }) => {
    e.preventDefault()
    e.stopPropagation()
    const el = e.currentTarget
    const x0 = e.clientX
    const w0 = prefs.colWidths[c]
    const at = (x: number) => Math.min(COL_MAX, Math.max(COL_MIN, Math.round(w0 + x - x0)))
    el.setPointerCapture?.(e.pointerId)
    const move = (m: PointerEvent) => setDrag({ col: c, w: at(m.clientX) })
    const end = (u: PointerEvent) => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', end)
      el.removeEventListener('pointercancel', end)
      if (u.type === 'pointerup') setPref('colWidths', { ...prefs.colWidths, [c]: at(u.clientX) })
      setDrag(null)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
  }

  const headMenu = (e: MouseEvent) => {
    e.preventDefault()
    if (!wide()) return // no date columns to show
    openMenu({ x: e.clientX, y: e.clientY }, [
      {
        id: 'created',
        label: t('col.created'),
        checked: prefs.showCreated,
        onSelect: () => setPref('showCreated', !prefs.showCreated),
      },
    ])
  }

  // Search hits stay in the server's order (selection.ts): their headers are plain labels, no arrow, no sorting.
  const sortState = () => (props.sort ? props.sort.state : prefs.sort)
  const setSort = (s: SortState) => (props.sort ? props.sort.set(s) : setPref('sort', s))
  /** The phone's one column after the name: the sort key when that is a date or the type, else the size. Search hits
   *  have no dates and no sorting, so they keep the size. */
  const narrowCol = (): Col => {
    const k = sortState().key
    return props.where || !k || k === 'name' || k === 'size' ? 'size' : k // no key: the server's order
  }
  const narrowDate = () => {
    const c = narrowCol()
    return c === 'modified' || c === 'created' ? c : null
  }
  const narrowCell = (o: Obj) => {
    const d = narrowDate()
    if (d) return formatShortDate(o[d])
    return narrowCol() === 'type' ? label(o) : o.is_dir ? '' : formatSize(o.size)
  }
  const Head = (p: { by: SortKey; right?: boolean; col?: Col }) => {
    const dir = () => (!props.where && sortState().key === p.by ? sortState().dir : null)
    return (
      <div
        class="ft-h"
        classList={{ r: p.right }}
        role="columnheader"
        aria-sort={dir() === 'asc' ? 'ascending' : dir() === 'desc' ? 'descending' : undefined}
      >
        <Show when={!props.where} fallback={<span class="ft-hb plain">{t(LABEL[p.by])}</span>}>
          <button
            type="button"
            class="ft-hb"
            onMouseDown={(e) => e.preventDefault()} // sorting keeps focus on the list
            onClick={() => setSort(nextSort(sortState(), p.by))}
          >
            {t(LABEL[p.by])}
            <Show when={dir()}>
              <span class="so" aria-hidden="true">{dir() === 'asc' ? '▲' : '▼'}</span>
            </Show>
          </button>
        </Show>
        <Show when={wide() && p.col}>{(c) => <span class="ft-rs" aria-hidden="true" onPointerDown={(e) => startResize(c(), e)} />}</Show>
      </div>
    )
  }

  const header = (
    <div class="ft-head" role="row" aria-rowindex="1" onContextMenu={headMenu}>
      <div
        class="ft-h ft-ck"
        role="columnheader"
        onMouseDown={ev.masterCheckEvents.onMouseDown}
        onClick={ev.masterCheckEvents.onClick}
        onDblClick={ev.masterCheckEvents.onDblClick}
      >
        <input ref={ev.masterRef(true)} type="checkbox" class="ck" />
      </div>
      <Head by="name" />
      <Show when={where()}>
        <div class="ft-h" role="columnheader">
          <span class="ft-hb plain">{t('search.where')}</span>
        </div>
      </Show>
      <Show when={wide()} fallback={<Head by={narrowCol()} right col={narrowCol()} />}>
        <Head by="size" right col="size" />
        <Head by="type" col="type" />
        <Show when={!props.where}>
          <Head by="modified" col="modified" />
          <Show when={prefs.showCreated}>
            <Head by="created" col="created" />
          </Show>
        </Show>
      </Show>
    </div>
  )

  const Row = (i: number) => {
    const o = () => props.objs[i]!
    const selected = () => props.sel.selected.has(o().name)
    const on = ev.itemEvents(o)
    const check = ev.checkEvents(o)
    return (
      <div
        id={`${uid}-${i}`}
        class="ft-row"
        classList={{ sel: selected(), cur: isCursor(o().name) }}
        role="row"
        aria-rowindex={i + 2}
        aria-selected={selected()}
        onPointerDown={on.onPointerDown}
        onMouseDown={on.onMouseDown}
        onClick={on.onClick}
        onDblClick={on.onDblClick}
        onContextMenu={on.onContextMenu}
      >
        <div class="ft-c ft-ck" role="gridcell">
          <input type="checkbox" class="ck" tabindex="-1" aria-hidden="true" checked={selected()} onClick={check.onClick} onDblClick={check.onDblClick} />
        </div>
        <div class="ft-c ft-nm" role="gridcell">
          <FileIcon kind={fileKind(o())} />
          <a href={props.hrefOf(o())} tabindex="-1" draggable={false}>
            {where() ? basename(o().name) : o().name}
          </a>
        </div>
        <Show when={where()}>
          {(w) => (
            <div class="ft-c m" role="gridcell">
              <button
                type="button"
                class="ft-loc"
                tabindex="-1"
                title={w().of(o())}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  w().go(w().of(o()))
                }}
                onDblClick={(e) => e.stopPropagation()}
              >
                {w().of(o())}
              </button>
            </div>
          )}
        </Show>
        <Show
          when={wide()}
          fallback={
            <div class="ft-c m r" role="gridcell" title={narrowDate() ? formatDate(o()[narrowDate()!]) : undefined}>
              {narrowCell(o())}
            </div>
          }
        >
          <div class="ft-c m r" role="gridcell">{o().is_dir ? '' : formatSize(o().size)}</div>
          <div class="ft-c m" role="gridcell">{label(o())}</div>
          <Show when={!props.where}>
            <div class="ft-c m" role="gridcell">{formatDate(o().modified)}</div>
            <Show when={prefs.showCreated}>
              <div class="ft-c m" role="gridcell">{formatDate(o().created)}</div>
            </Show>
          </Show>
        </Show>
      </div>
    )
  }

  // Created once so the observer never loses it to a re-render of `after`.
  const end = (<div class="fv-end" />) as HTMLDivElement
  createEffect(() => {
    const cb = props.onNearEnd
    if (!cb) return
    void props.objs // re-observe on every change so the next report is fresh, never a stale "still near"
    onCleanup(observeNearEnd(box.querySelector('.ft-body')!, end, 5 * rh(), cb))
  })

  const cursorAt = () => ev.indexOf(props.sel.cursor)
  // The grid is the column header and the rows; the folder's header text, the readme and 加载更多 scroll with them but
  // sit beside it (a grid holds rows only).
  const grid = (rows: JSX.Element) => (
    <div
      ref={root}
      class="ft"
      classList={{ kbd: ev.kbd(), 'has-cur': cursorAt() >= 0, selecting: touchSelecting() }}
      role="grid"
      aria-label={t('files.list')}
      aria-multiselectable="true"
      aria-rowcount={props.objs.length + 1}
      aria-activedescendant={cursorAt() >= 0 ? `${uid}-${cursorAt()}` : undefined}
      tabindex="0"
      style={{ '--ft-cols': tracks(), '--ft-min': `${minWidth()}px`, '--ft-rh': `${rh()}px` }}
      onKeyDown={ev.gridEvents.onKeyDown}
      onFocus={ev.gridEvents.onFocus}
    >
      {header}
      {rows}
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
      <VirtualList
        class="ft-body"
        count={props.objs.length}
        rowHeight={rh()}
        stickyTop={headH()}
        before={props.before}
        wrap={grid}
        after={
          <>
            {end}
            {props.after}
          </>
        }
        renderRow={Row}
        ref={(api) => {
          vl = api
          const at = cursorAt()
          if (at >= 0) api.scrollToIndex(at)
          props.ref?.({
            reveal: (name) => {
              const i = ev.indexOf(name)
              if (i >= 0) vl?.scrollToIndex(i)
            },
            metrics: () => {
              const h = box.querySelector<HTMLElement>('.ft-body')?.clientHeight ?? 0
              return { page: Math.max(1, Math.floor((h - headH()) / rh()) - 1) }
            },
            focus: ev.focus,
          })
        }}
      />
    </div>
  )
}

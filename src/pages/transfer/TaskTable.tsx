import { createEffect, createMemo, createRenderEffect, createSelector, createSignal, createUniqueId, Match, Show, Switch, type JSX } from 'solid-js'
import { t } from '~/i18n'
import { fileKind } from '~/lib/filetype'
import { pointerAction, selSummary, type Sel, type SelAction } from '~/lib/selection'
import { createTouchPress } from '~/pages/files/touch'
import type { UploadItem } from '~/state/uploads'
import { narrow } from '~/state/viewport'
import { FileIcon } from '~/ui/FileIcon'
import { Icon } from '~/ui/Icon'
import { VirtualList, type VirtualListApi } from '~/ui/VirtualList'
import { GroupRowCells, LocalRowCells, TaskRowCells, type SpeedInfo } from './TaskCells'
import type { GroupRow, LocalRow, Row, TaskRow } from './rows'
import type { Op } from './taskOps'

const HEAD_H = 28
const ROW_H = 28
const NARROW_ROW_H = 44
const ZERO_SPEED: SpeedInfo = { speed: 0, eta: null }
const MODIFIERS = new Set(['Shift', 'Control', 'Meta', 'Alt', 'AltGraph', 'CapsLock'])

export interface VisibleEntry {
  row: Row
  depth: 0 | 1
}

export interface TaskTableApi {
  el: HTMLDivElement
  reveal(key: string): void
  page(): number
}

export interface TaskTableProps {
  rows: readonly VisibleEntry[]
  sel: Sel
  expanded: ReadonlySet<string>
  admin: boolean
  selecting?: boolean
  onSelectingChange?: (v: boolean) => void
  speedOf: (key: string) => SpeedInfo
  localOf: (id: string) => UploadItem | undefined
  onSelect: (a: SelAction) => void
  onToggleGroup: (key: string) => void
  onRowOp: (op: Op, row: Row) => void
  onRowTap?: (row: Row) => void
  onCopyLink: (url: string) => void
  onKeyDown: (e: KeyboardEvent) => void
  onContextMenu: (e: MouseEvent, row: Row | null, at?: { x: number; y: number }) => void
  ref?: (api: TaskTableApi) => void
}

export function TaskTable(props: TaskTableProps) {
  let root!: HTMLDivElement
  let box!: HTMLDivElement
  let vl: VirtualListApi | undefined
  const uid = createUniqueId()
  const [kbd, setKbd] = createSignal(false)
  const [localSelecting, setLocalSelecting] = createSignal(false)
  const selecting = () => (props.selecting !== undefined ? props.selecting : localSelecting())
  const setSelecting = (v: boolean) => {
    setLocalSelecting(v)
    props.onSelectingChange?.(v)
  }
  const isCursor = createSelector(() => props.sel.cursor)
  const rowH = () => (narrow() ? NARROW_ROW_H : ROW_H)

  let pointer = 'mouse'
  const touched = (e: MouseEvent) => {
    const p = (e as PointerEvent).pointerType
    return p ? p === 'touch' : pointer === 'touch'
  }
  const toggleTouch = (key: string) => {
    props.onSelect({ t: 'toggle', name: key })
    setSelecting(props.sel.selected.size > 0)
  }
  const press = createTouchPress((key) => {
    if (selecting() && props.sel.selected.size) return toggleTouch(key)
    props.onSelect({ t: 'click', name: key })
    setSelecting(props.sel.selected.size > 0)
  })
  createEffect(() => {
    if (props.sel.selected.size === 0) setSelecting(false)
  })

  const tracks = () =>
    narrow()
      ? '36px minmax(0, 1fr) 84px' // a phone's row has two lines: the state goes under the name (transfer.css)
      : props.admin
        ? '32px minmax(160px, 1fr) 92px 150px 92px 72px 110px 118px 88px'
        : '32px minmax(160px, 1fr) 92px 150px 92px 72px 110px 118px'
  const minW = () => (narrow() ? 280 : props.admin ? 902 : 814)
  const cursorIdx = () => (props.sel.cursor ? props.rows.findIndex((v) => v.row.key === props.sel.cursor) : -1)
  const rowKeys = createMemo(() => props.rows.map((v) => v.row.key))
  const summary = createMemo(() => selSummary(props.sel.selected, rowKeys()))
  let master: HTMLInputElement | undefined
  const syncMaster = () => {
    const s = summary()
    const lbl = t(s.all ? 'act.deselectAll' : 'act.selectAll')
    if (!master) return
    master.checked = s.all
    master.indeterminate = s.some
    master.disabled = !s.total
    master.setAttribute('aria-label', lbl)
  }
  const masterRef = (el: HTMLInputElement) => {
    master = el
    syncMaster()
  }
  createRenderEffect(syncMaster)
  const keepMasterFocus = (e: MouseEvent) => {
    e.preventDefault()
    root.focus({ preventScroll: true })
  }
  const toggleAll = (e: MouseEvent) => {
    e.stopPropagation()
    const s = summary()
    if (s.total === 0) return
    if (s.all) {
      props.onSelect({ t: 'clear' })
      setSelecting(false)
    } else {
      props.onSelect({ t: 'all' })
      if (touched(e)) setSelecting(true)
    }
    syncMaster()
  }

  const header = (
    <div class="ft-head" role="row" aria-rowindex="1">
      <div class="ft-h ft-ck" role="columnheader" onMouseDown={keepMasterFocus} onClick={toggleAll} onDblClick={(e) => e.stopPropagation()}>
        <input ref={masterRef} type="checkbox" class="ck" />
      </div>
      <div class="ft-h" role="columnheader"><span class="ft-hb plain">{t('transfer.col_name')}</span></div>
      <div class="ft-h" role="columnheader"><span class="ft-hb plain">{t('transfer.col_state')}</span></div>
      <div class="ft-h" role="columnheader"><span class="ft-hb plain">{t('transfer.col_progress')}</span></div>
      <Show when={!narrow()}>
        <div class="ft-h r" role="columnheader"><span class="ft-hb plain">{t('transfer.col_speed')}</span></div>
        <div class="ft-h r" role="columnheader"><span class="ft-hb plain">{t('transfer.col_eta')}</span></div>
        <div class="ft-h r" role="columnheader"><span class="ft-hb plain">{t('transfer.col_size')}</span></div>
        <div class="ft-h" role="columnheader"><span class="ft-hb plain">{t('transfer.col_dest')}</span></div>
        <Show when={props.admin}>
          <div class="ft-h" role="columnheader"><span class="ft-hb plain">{t('transfer.col_creator')}</span></div>
        </Show>
      </Show>
    </div>
  )

  const renderRow = (i: number) => {
    const entry = () => props.rows[i]
    return (
      <Show when={entry()}>
        {(v) => {
          const row = () => v().row
          const kind = createMemo(() => row().kind)
          const key = () => row().key
          const selected = () => props.sel.selected.has(key())
          const isDone = () => {
            const r = row()
            if (r.kind === 'task') return r.task.state === 2
            if (r.kind === 'group') return r.state === 2
            return props.localOf(r.id)?.status === 'done'
          }
          const asGroup = () => row() as GroupRow
          const asTask = () => row() as TaskRow
          const asLocal = () => row() as LocalRow

          return (
            <div
              id={`${uid}-${i}`}
              class="ft-row tt-row"
              classList={{ sel: selected(), cur: isCursor(key()), sub: v().depth === 1, done: isDone() }}
              role="row"
              aria-rowindex={i + 2}
              aria-selected={selected()}
              onPointerDown={(e) => {
                pointer = e.pointerType || 'mouse'
                if (pointer === 'touch') press.start(e, key())
                else press.reset()
              }}
              onMouseDown={(e) => {
                setKbd(false)
                if (!(e.target as Element).closest('button, a, input')) root.focus({ preventScroll: true })
              }}
              onClick={(e) => {
                if (press.takeClick()) return
                if (!touched(e)) return props.onSelect(pointerAction(e, key()))
                if (selecting() || (e.target as Element).closest('.ft-ck')) return toggleTouch(key())
                if (!(e.target as Element).closest('button, a, input')) props.onRowTap?.(row())
              }}
              onContextMenu={(e) => {
                if (press.contextMenu(e)) {
                  e.preventDefault()
                  e.stopPropagation()
                  return
                }
                e.preventDefault()
                e.stopPropagation()
                root.focus({ preventScroll: true })
                props.onContextMenu(e, row())
              }}
            >
              <div class="ft-c ft-ck" role="gridcell">
                <input
                  type="checkbox"
                  class="ck"
                  tabindex="-1"
                  aria-hidden="true"
                  checked={selected()}
                  onClick={(e) => {
                    e.stopPropagation()
                    if (press.takeClick()) return e.preventDefault()
                    if (touched(e)) toggleTouch(key())
                    else props.onSelect({ t: 'toggle', name: key() })
                  }}
                />
              </div>
              <div class="ft-c ft-nm tt-nm" role="gridcell">
                <Switch>
                  <Match when={kind() === 'group'}>
                    <button
                      type="button"
                      class="tt-exp"
                      tabindex="-1"
                      aria-label={t('task.expand_group')}
                      aria-expanded={props.expanded.has(asGroup().key)}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        props.onToggleGroup(asGroup().key)
                      }}
                    >
                      <Icon name={props.expanded.has(asGroup().key) ? 'chevron-down' : 'chevron-right'} size={12} />
                    </button>
                    <FileIcon kind="folder" />
                    <span class="tt-name" title={asGroup().name}>{asGroup().name}</span>
                    <span class="tt-cnt">{t('task.group_files', { n: asGroup().total })}</span>
                  </Match>
                  <Match when={kind() === 'task'}>
                    <FileIcon kind={asTask().icon} />
                    <span class="tt-name" title={asTask().name}>{asTask().name}</span>
                  </Match>
                  <Match when={kind() === 'local'}>
                    <Show when={props.localOf(asLocal().id)}>
                      {(u) => (
                        <>
                          <FileIcon kind={fileKind({ is_dir: false, type: 0, name: u().name })} />
                          <span class="tt-name" title={u().relPath}>{u().name}</span>
                        </>
                      )}
                    </Show>
                  </Match>
                </Switch>
              </div>
              <Switch>
                <Match when={kind() === 'task'}>
                  <TaskRowCells row={asTask()} speed={props.speedOf(asTask().key) ?? ZERO_SPEED} admin={props.admin} onOp={props.onRowOp} onCopyLink={props.onCopyLink} />
                </Match>
                <Match when={kind() === 'group'}>
                  <GroupRowCells row={asGroup()} speed={props.speedOf(asGroup().key) ?? ZERO_SPEED} admin={props.admin} onOp={props.onRowOp} />
                </Match>
                <Match when={kind() === 'local'}>
                  <LocalRowCells row={asLocal()} getItem={props.localOf} admin={props.admin} onOp={props.onRowOp} />
                </Match>
              </Switch>
            </div>
          )
        }}
      </Show>
    )
  }

  const onGridContextMenu = (e: MouseEvent) => {
    if (e.target !== root) return
    e.preventDefault()
    const idx = cursorIdx()
    const target = idx >= 0 ? props.rows[idx]!.row : props.rows.find((v) => props.sel.selected.has(v.row.key))?.row ?? null
    const el = target ? root.querySelector('.tt-row.cur, .tt-row.sel') : null
    const r = (el ?? root).getBoundingClientRect()
    props.onContextMenu(e, target, el ? { x: r.left + Math.min(40, r.width / 2), y: r.bottom } : { x: r.left + 8, y: r.top + 8 })
  }

  const grid = (body: JSX.Element) => (
    <div
      ref={root}
      class="ft tt"
      classList={{ kbd: kbd(), 'has-cur': cursorIdx() >= 0, selecting: selecting() }}
      role="grid"
      aria-label={t('transfer.list')}
      aria-multiselectable="true"
      aria-rowcount={props.rows.length + 1}
      aria-activedescendant={cursorIdx() >= 0 ? `${uid}-${cursorIdx()}` : undefined}
      tabindex="0"
      style={{ '--ft-cols': tracks(), '--ft-min': `${minW()}px`, '--ft-rh': `${rowH()}px` }}
      onKeyDown={(e) => {
        if (e.target !== root) return
        if (!MODIFIERS.has(e.key)) setKbd(true)
        props.onKeyDown(e)
      }}
      onContextMenu={onGridContextMenu}
    >
      {header}
      <Show when={props.rows.length > 0} fallback={<div class="tt-empty">{t('transfer.empty')}</div>}>
        {body}
      </Show>
    </div>
  )

  return (
    <div
      ref={box}
      class="fv"
      onPointerDown={(e) => { pointer = e.pointerType || 'mouse'; if (pointer !== 'touch') press.reset() }}
      onClick={(e) => {
        if (!(e.target as Element).closest('.tt-row, button, a, input, [role="columnheader"]')) props.onSelect({ t: 'clear' })
      }}
    >
      <VirtualList
        class="ft-body"
        count={props.rows.length}
        rowHeight={rowH()}
        stickyTop={HEAD_H}
        wrap={grid}
        renderRow={renderRow}
        ref={(api) => {
          vl = api
          props.ref?.({
            el: root,
            reveal: (key) => { const i = props.rows.findIndex((v) => v.row.key === key); if (i >= 0) vl?.scrollToIndex(i) },
            page: () => Math.max(1, Math.floor(((box.querySelector<HTMLElement>('.ft-body')?.clientHeight ?? 0) - HEAD_H) / rowH()) - 1),
          })
        }}
      />
    </div>
  )
}

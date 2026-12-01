import { createMemo, createSelector, createSignal, createUniqueId, Match, Show, Switch, type JSX } from 'solid-js'
import { t } from '~/i18n'
import { fileKind } from '~/lib/filetype'
import { pointerAction, type Sel, type SelAction } from '~/lib/selection'
import type { UploadItem } from '~/state/uploads'
import { FileIcon } from '~/ui/FileIcon'
import { Icon } from '~/ui/Icon'
import { VirtualList, type VirtualListApi } from '~/ui/VirtualList'
import { GroupRowCells, LocalRowCells, TaskRowCells, type SpeedInfo } from './TaskCells'
import type { GroupRow, LocalRow, Row, TaskRow } from './rows'
import type { Op } from './taskOps'

const ROW_H = 28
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
  speedOf: (key: string) => SpeedInfo
  localOf: (id: string) => UploadItem | undefined
  onSelect: (a: SelAction) => void
  onToggleGroup: (key: string) => void
  onRowOp: (op: Op, row: Row) => void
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
  const isCursor = createSelector(() => props.sel.cursor)
  const tracks = () =>
    props.admin
      ? '32px minmax(160px, 1fr) 92px 150px 92px 72px 110px 118px 88px'
      : '32px minmax(160px, 1fr) 92px 150px 92px 72px 110px 118px'
  const minW = () => (props.admin ? 902 : 814)
  const cursorIdx = () => (props.sel.cursor ? props.rows.findIndex((v) => v.row.key === props.sel.cursor) : -1)

  const header = (
    <div class="ft-head" role="row" aria-rowindex="1">
      <div class="ft-h" role="columnheader" />
      <div class="ft-h" role="columnheader"><span class="ft-hb plain">{t('transfer.col_name')}</span></div>
      <div class="ft-h" role="columnheader"><span class="ft-hb plain">{t('transfer.col_state')}</span></div>
      <div class="ft-h" role="columnheader"><span class="ft-hb plain">{t('transfer.col_progress')}</span></div>
      <div class="ft-h r" role="columnheader"><span class="ft-hb plain">{t('transfer.col_speed')}</span></div>
      <div class="ft-h r" role="columnheader"><span class="ft-hb plain">{t('transfer.col_eta')}</span></div>
      <div class="ft-h r" role="columnheader"><span class="ft-hb plain">{t('transfer.col_size')}</span></div>
      <div class="ft-h" role="columnheader"><span class="ft-hb plain">{t('transfer.col_dest')}</span></div>
      <Show when={props.admin}>
        <div class="ft-h" role="columnheader"><span class="ft-hb plain">{t('transfer.col_creator')}</span></div>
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
              onMouseDown={(e) => {
                setKbd(false)
                if (!(e.target as Element).closest('button, a, input')) root.focus({ preventScroll: true })
              }}
              onClick={(e) => props.onSelect(pointerAction(e, key()))}
              onContextMenu={(e) => {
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
                    props.onSelect({ t: 'toggle', name: key() })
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
                  <TaskRowCells
                    row={asTask()}
                    speed={props.speedOf(asTask().key) ?? ZERO_SPEED}
                    admin={props.admin}
                    onOp={props.onRowOp}
                    onCopyLink={props.onCopyLink}
                  />
                </Match>
                <Match when={kind() === 'group'}>
                  <GroupRowCells
                    row={asGroup()}
                    speed={props.speedOf(asGroup().key) ?? ZERO_SPEED}
                    admin={props.admin}
                    onOp={props.onRowOp}
                  />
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
      classList={{ kbd: kbd(), 'has-cur': cursorIdx() >= 0 }}
      role="grid"
      aria-label={t('transfer.list')}
      aria-multiselectable="true"
      aria-rowcount={props.rows.length + 1}
      aria-activedescendant={cursorIdx() >= 0 ? `${uid}-${cursorIdx()}` : undefined}
      tabindex="0"
      style={{ '--ft-cols': tracks(), '--ft-min': `${minW()}px`, '--ft-rh': `${ROW_H}px` }}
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
      onClick={(e) => {
        if (!(e.target as Element).closest('.tt-row, button, a, input, [role="columnheader"]')) {
          props.onSelect({ t: 'clear' })
        }
      }}
    >
      <VirtualList
        class="ft-body"
        count={props.rows.length}
        rowHeight={ROW_H}
        stickyTop={ROW_H}
        wrap={grid}
        renderRow={renderRow}
        ref={(api) => {
          vl = api
          props.ref?.({
            el: root,
            reveal: (key) => {
              const i = props.rows.findIndex((v) => v.row.key === key)
              if (i >= 0) vl?.scrollToIndex(i)
            },
            page: () => {
              const h = box.querySelector<HTMLElement>('.ft-body')?.clientHeight ?? 0
              return Math.max(1, Math.floor((h - ROW_H) / ROW_H) - 1)
            },
          })
        }}
      />
    </div>
  )
}

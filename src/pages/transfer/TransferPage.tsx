import { createEffect, createMemo, createSignal, on, onCleanup, Show } from 'solid-js'
import { settingList } from '~/api/admin'
import { offlineTools } from '~/api/offline'
import type { TaskInfo, TaskType } from '~/api/task'
import { emptySel, reduceSel, selSummary, type Sel, type SelAction } from '~/lib/selection'
import { createSpeedTracker } from '~/lib/speed'
import { phaseOf, TYPES_OF, type Filter } from '~/lib/task-state'
import { copyLines } from '~/pages/files/fileOps'
import { fileKeymap } from '~/pages/files/keyboard'
import { navigate } from '~/state/router'
import { account, isAdmin, me } from '~/state/session'
import { pollAllowed, tasks, watchTasks } from '~/state/tasks'
import { uploadQueue, type UploadItem, type UploadStatus } from '~/state/uploads'
import { narrow } from '~/state/viewport'
import { setFocusHome } from '~/ui/focus'
import { openMenu, openSheet } from '~/ui/Menu'
import { Downloaders } from './Downloaders'
import type { SpeedInfo } from './TaskCells'
import { TaskTable, type TaskTableApi } from './TaskTable'
import { TaskToolbar } from './TaskToolbar'
import { t } from '~/i18n'
import { TransferCatSelect, TransferSide } from './TransferSide'
import { TransferSelectBar, TransferStatus } from './TransferStatus'
import { categoryOfSub, filterCounts, groupBytes, localPhase, taskRows, visibleRows, withLocal, type Row } from './rows'
import { allows, buildTaskMenu, confirmAndClear, confirmAndRunOp, picked, pickedRow } from './taskOps'
import { buildTaskSheet } from './taskSheet'

const ZERO_SPEED: SpeedInfo = { speed: 0, eta: null }

export default function TransferPage(props: { sub: string }) {
  const isDownloaders = () => props.sub === 'downloaders'
  const cat = createMemo(() => categoryOfSub(props.sub))
  const types = createMemo(() => TYPES_OF[cat()])
  const [filter, setFilter] = createSignal<Filter>('all')
  const [expanded, setExpanded] = createSignal<ReadonlySet<string>>(new Set())
  const [sel, setSel] = createSignal<Sel>(emptySel)
  const [touchSelecting, setTouchSelecting] = createSignal(false)
  const [dlReady, setDlReady] = createSignal<ReadonlySet<string>>(new Set())
  const [dlValues, setDlValues] = createSignal<Record<string, string>>({})

  let tableApi: TaskTableApi | undefined
  onCleanup(setFocusHome(() => tableApi?.el ?? null))
  onCleanup(watchTasks(types))

  if (pollAllowed()) void tasks.refreshDone(types())

  const loadSideTools = () => {
    if (!pollAllowed() || !isAdmin() || isDownloaders()) return
    void Promise.all([settingList(5), offlineTools()]).then(([s, r]) => {
      if (s.code === 200) {
        const map: Record<string, string> = {}
        for (const it of s.data ?? []) map[it.key] = it.value
        setDlValues(map)
      }
      if (r.code === 200) setDlReady(new Set(r.data ?? []))
    })
  }
  loadSideTools()
  createEffect(on(account, loadSideTools, { defer: true }))

  const refresh = () => {
    if (!pollAllowed()) return
    const ts = types()
    void tasks.refreshUndone(ts)
    void tasks.refreshDone(ts)
  }
  createEffect(on(cat, () => {
    setTouchSelecting(false)
    refresh()
  }, { defer: true }))

  const onFilter = (f: Filter) => {
    setFilter(f)
    refresh()
  }

  const entries = createMemo(() => {
    const out: { type: TaskType; task: TaskInfo }[] = []
    const seen = new Set<string>()
    for (const type of types()) {
      for (const task of tasks.undone(type)) {
        const k = `${type}:${task.id}`
        if (!seen.has(k)) {
          seen.add(k)
          out.push({ type, task })
        }
      }
      for (const task of tasks.done(type)) {
        const k = `${type}:${task.id}`
        if (!seen.has(k)) {
          seen.add(k)
          out.push({ type, task })
        }
      }
    }
    return out
  })

  const tracker = createSpeedTracker()
  createEffect(on(account, () => tracker.reset(), { defer: true }))

  const taskSpeeds = createMemo(() => {
    const now = Date.now()
    const map = new Map<string, SpeedInfo>()
    const keep = new Set<string>()
    for (const { type, task } of entries()) {
      const k = `${type}:${task.id}`
      keep.add(k)
      map.set(k, tracker.update(k, { progress: task.progress, total: task.total_bytes, state: task.state, t: now }))
    }
    tracker.forget(keep)
    return map
  })

  const includeLocal = () => cat() === 'all' || cat() === 'upload'
  const localIds = createMemo(() => (includeLocal() ? uploadQueue.uploads().map((u) => ({ id: u.id })) : []))
  const localPos = createMemo(() => {
    const m = new Map<string, number>()
    if (includeLocal()) {
      const items = uploadQueue.uploads()
      for (let i = 0; i < items.length; i++) m.set(items[i]!.id, i)
    }
    return m
  })
  const localOf = (id: string): UploadItem | undefined => {
    const i = localPos().get(id)
    return i === undefined ? undefined : uploadQueue.uploads()[i]
  }
  const statusMap = createMemo(() => {
    const m = new Map<string, UploadStatus>()
    if (includeLocal()) for (const u of uploadQueue.uploads()) m.set(u.id, u.status)
    return m
  })

  const baseRows = createMemo(() => taskRows(entries(), me()?.base_path ?? '/'))
  const allRows = createMemo(() => withLocal(baseRows(), localIds(), cat()))
  const vis = createMemo(() =>
    visibleRows(allRows(), {
      filter: filter(),
      expanded: expanded(),
      statusOf: (id) => statusMap().get(id) ?? 'done',
    }),
  )

  const visKeys = createMemo(() => vis().map((v) => v.row.key))
  let prevKeys: string[] = []
  createEffect(() => {
    const keys = visKeys()
    setSel((s) => reduceSel(s, { t: 'prune', prev: prevKeys }, keys))
    prevKeys = keys
  })

  const groupSpeeds = createMemo(() => {
    const map = new Map<string, SpeedInfo>()
    const sp = taskSpeeds()
    for (const r of baseRows()) {
      if (r.kind !== 'group') continue
      let speed = 0
      for (const m of r.members) speed += sp.get(m.key)?.speed ?? 0
      const b = groupBytes(r.members)
      const rem = Math.max(0, b.total - b.sent)
      map.set(r.key, { speed, eta: speed > 0 && b.total > 0 ? rem / speed : null })
    }
    return map
  })

  const speedOf = (key: string): SpeedInfo => taskSpeeds().get(key) ?? groupSpeeds().get(key) ?? ZERO_SPEED
  const counts = createMemo(() => {
    const phases = entries().map((e) => phaseOf(e.task.state))
    if (includeLocal()) for (const st of statusMap().values()) phases.push(localPhase(st))
    return filterCounts(phases)
  })
  const running = createMemo(() => tasks.running(types()) + (includeLocal() ? uploadQueue.activeCount() : 0))
  const backendSpeed = createMemo(() => {
    let sum = 0
    for (const s of taskSpeeds().values()) sum += s.speed
    return sum
  })
  const uploadingLocal = createMemo(() =>
    includeLocal() ? uploadQueue.uploads().filter((u) => u.status === 'uploading') : [],
  )
  const totalSpeed = createMemo(() => backendSpeed() + uploadingLocal().reduce((sum, u) => sum + u.speed, 0))

  const currentPicked = createMemo(() => picked(allRows(), sel().selected))
  const onSelect = (a: SelAction) => setSel((s) => reduceSel(s, a, visKeys()))
  const setGroupOpen = (key: string, open?: boolean) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (open ?? !next.has(key)) next.add(key)
      else next.delete(key)
      return next
    })
  }

  const destOfRow = (r: Row | null): string | null =>
    !r ? null : r.kind === 'local' ? (localOf(r.id)?.dir ?? null) : r.dest.path

  const onContextMenu = (e: MouseEvent, row: Row | null, at?: { x: number; y: number }) => {
    if (row && !sel().selected.has(row.key)) onSelect({ t: 'click', name: row.key })
    const items = buildTaskMenu(currentPicked(), destOfRow(row))
    if (items.length) openMenu(at ?? { x: e.clientX, y: e.clientY }, items, { keyboard: !!at })
  }
  const onRowTap = (row: Row) => {
    const items = buildTaskSheet(row, speedOf(row.key), row.kind === 'local' ? localOf(row.id) : undefined, {
      expanded: expanded().has(row.key),
      onToggleGroup: (k) => setGroupOpen(k),
    })
    const label = row.kind === 'local' ? (localOf(row.id)?.name ?? '') : row.name
    if (items.length) openSheet(items, label)
  }

  const singleSelectedRow = () => {
    if (sel().selected.size !== 1) return null
    const [key] = sel().selected
    return vis().find((v) => v.row.key === key)?.row ?? null
  }
  const batchItems = createMemo(() => buildTaskMenu(currentPicked(), destOfRow(singleSelectedRow())))
  const openBatchSheet = (e: MouseEvent) => {
    const items = batchItems()
    if (items.length) openSheet(items, t('tool.more'), e.currentTarget as HTMLElement)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    const curKey = sel().cursor
    const curRow = curKey ? vis().find((v) => v.row.key === curKey)?.row ?? null : null
    if (curRow?.kind === 'group' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      setGroupOpen(curRow.key, e.key === 'ArrowRight')
      e.preventDefault()
      return
    }
    if (e.key === 'Escape') {
      onSelect({ t: 'clear' })
      e.preventDefault()
      return
    }
    const r = fileKeymap(e, { page: tableApi?.page() })
    if (!r) return
    if ('action' in r) {
      onSelect(r.action)
      if (sel().cursor) tableApi?.reveal(sel().cursor!)
      e.preventDefault()
    } else if ('command' in r) {
      if (r.command === 'selectAll') onSelect({ t: 'all' })
      else if (r.command === 'delete') void confirmAndRunOp('delete', currentPicked())
      else if (r.command === 'open') {
        const target = curRow ?? vis().find((v) => sel().selected.has(v.row.key))?.row ?? null
        if (target?.kind === 'group') setGroupOpen(target.key)
        else if (target?.kind === 'task' && target.task.state === 2 && target.dest.path) navigate(target.dest.path)
        else if (target?.kind === 'local' && localOf(target.id)?.status === 'done') {
          const d = localOf(target.id)?.dir
          if (d) navigate(d)
        }
      } else return
      e.preventDefault()
    }
  }

  return (
    <div class="tr">
      <Show when={!narrow()}>
        <TransferSide active={cat()} onDownloaders={isDownloaders()} ready={dlReady()} values={dlValues()} />
      </Show>
      <section class="tr-main">
        <Show when={narrow()}>
          <TransferCatSelect active={cat()} onDownloaders={isDownloaders()} />
        </Show>
        <Show
          when={!isDownloaders()}
          fallback={
            <Downloaders
              onChanged={({ ready, values }) => {
                setDlReady(ready)
                setDlValues(values)
              }}
            />
          }
        >
          <TaskToolbar
            filter={filter()}
            counts={counts()}
            canRetry={allows('retry', currentPicked())}
            canCancel={allows('cancel', currentPicked())}
            canDelete={allows('delete', currentPicked())}
            onRetry={() => void confirmAndRunOp('retry', currentPicked())}
            onCancel={() => void confirmAndRunOp('cancel', currentPicked())}
            onDelete={() => void confirmAndRunOp('delete', currentPicked())}
            onClear={(op) => void confirmAndClear(op, cat(), allRows(), isAdmin())}
            onFilter={onFilter}
            onRefresh={refresh}
          />
          <TaskTable
            rows={vis()}
            sel={sel()}
            expanded={expanded()}
            admin={isAdmin()}
            selecting={touchSelecting()}
            onSelectingChange={setTouchSelecting}
            speedOf={speedOf}
            localOf={localOf}
            onSelect={onSelect}
            onToggleGroup={(k) => setGroupOpen(k)}
            onRowOp={(op, r) => void confirmAndRunOp(op, pickedRow(r))}
            onRowTap={onRowTap}
            onCopyLink={(url) => void copyLines([url])}
            onKeyDown={onKeyDown}
            onContextMenu={onContextMenu}
            ref={(api) => (tableApi = api)}
          />
          <Show
            when={touchSelecting() && sel().selected.size > 0}
            fallback={<TransferStatus running={running()} speed={totalSpeed()} error={tasks.error()} />}
          >
            <TransferSelectBar
              count={sel().selected.size}
              allSelected={selSummary(sel().selected, visKeys()).all}
              canMore={batchItems().length > 0}
              onSelectAll={() => onSelect({ t: 'all' })}
              onMore={openBatchSheet}
              onClear={() => onSelect({ t: 'clear' })}
            />
          </Show>
        </Show>
      </section>
    </div>
  )
}

import { createEffect, createMemo, createSignal, on, onCleanup } from 'solid-js'
import type { TaskInfo, TaskType } from '~/api/task'
import { emptySel, reduceSel, type Sel, type SelAction } from '~/lib/selection'
import { createSpeedTracker } from '~/lib/speed'
import { phaseOf, TYPES_OF, type Filter } from '~/lib/task-state'
import { account, isAdmin, me } from '~/state/session'
import { tasks, watchTasks } from '~/state/tasks'
import { uploadQueue, type UploadStatus } from '~/state/uploads'
import { setFocusHome } from '~/ui/focus'
import type { SpeedInfo } from './TaskCells'
import { TaskTable } from './TaskTable'
import { TaskToolbar } from './TaskToolbar'
import { TransferSide } from './TransferSide'
import { TransferStatus } from './TransferStatus'
import { categoryOfSub, filterCounts, groupBytes, localPhase, taskRows, visibleRows, withLocal } from './rows'

const ZERO_SPEED: SpeedInfo = { speed: 0, eta: null }

export default function TransferPage(props: { sub: string }) {
  const cat = createMemo(() => categoryOfSub(props.sub))
  const types = createMemo(() => TYPES_OF[cat()])
  const [filter, setFilter] = createSignal<Filter>('all')
  const [expanded, setExpanded] = createSignal<ReadonlySet<string>>(new Set())
  const [sel, setSel] = createSignal<Sel>(emptySel)

  let gridEl: HTMLDivElement | undefined
  onCleanup(setFocusHome(() => gridEl ?? null))
  onCleanup(watchTasks(types))

  // watchTasks already triggers refreshUndone immediately on mount; only fetch done on entry.
  void tasks.refreshDone(types())

  createEffect(
    on(
      cat,
      () => {
        const ts = types()
        void tasks.refreshUndone(ts)
        void tasks.refreshDone(ts)
      },
      { defer: true },
    ),
  )

  const refresh = () => {
    const ts = types()
    void tasks.refreshUndone(ts)
    void tasks.refreshDone(ts)
  }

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
        if (seen.has(k)) continue
        seen.add(k)
        out.push({ type, task })
      }
      for (const task of tasks.done(type)) {
        const k = `${type}:${task.id}`
        if (seen.has(k)) continue
        seen.add(k)
        out.push({ type, task })
      }
    }
    return out
  })

  const tracker = createSpeedTracker()
  createEffect(
    on(
      account,
      () => tracker.reset(),
      { defer: true },
    ),
  )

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
  const statusMap = createMemo(() => {
    const m = new Map<string, UploadStatus>()
    if (includeLocal()) {
      for (const u of uploadQueue.uploads()) m.set(u.id, u.status)
    }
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
    if (includeLocal()) {
      for (const st of statusMap().values()) phases.push(localPhase(st))
    }
    return filterCounts(phases)
  })

  const running = createMemo(() => tasks.running(types()) + (includeLocal() ? uploadQueue.activeCount() : 0))

  const totalSpeed = createMemo(() => {
    let sum = 0
    for (const s of taskSpeeds().values()) sum += s.speed
    if (includeLocal()) {
      for (const u of uploadQueue.uploads()) if (u.status === 'uploading') sum += u.speed
    }
    return sum
  })

  const onSelect = (a: SelAction) => setSel((s) => reduceSel(s, a, visKeys()))

  const onToggleGroup = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }

  return (
    <div class="tr">
      <TransferSide active={cat()} />
      <section class="tr-main">
        <TaskToolbar filter={filter()} counts={counts()} onFilter={onFilter} onRefresh={refresh} />
        <TaskTable
          rows={vis()}
          sel={sel()}
          expanded={expanded()}
          admin={isAdmin()}
          speedOf={speedOf}
          onSelect={onSelect}
          onToggleGroup={onToggleGroup}
          ref={(el) => (gridEl = el)}
        />
        <TransferStatus running={running()} speed={totalSpeed()} error={tasks.error()} />
      </section>
    </div>
  )
}

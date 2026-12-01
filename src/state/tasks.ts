import { batch, createSignal, type Accessor, type Setter } from 'solid-js'
import type { Resp } from '~/api/http'
import { taskList, type TaskInfo, type TaskType } from '~/api/task'
import { ALL_TYPES, runningCount } from '~/lib/task-state'
import { startPolling, type Visibility } from './poll'
import { account, isGuest, onAccountReset, relogin } from './session'
import { uploadQueue } from './uploads'

export interface TaskStore {
  undone(type: TaskType): readonly TaskInfo[]
  done(type: TaskType): readonly TaskInfo[]
  error(): string | null
  refreshUndone(types: readonly TaskType[], o?: { done?: boolean }): Promise<void>
  refreshDone(types: readonly TaskType[]): Promise<void>
  running(types?: readonly TaskType[]): number
  reset(): void
}

type TaskPair = [Accessor<readonly TaskInfo[]>, Setter<readonly TaskInfo[]>]

export function createTaskStore(deps: {
  list: (type: TaskType, which: 'undone' | 'done') => Promise<Resp<TaskInfo[] | null>>
  account: () => string
}): TaskStore {
  const undoneSigs = {} as Record<TaskType, TaskPair>
  const doneSigs = {} as Record<TaskType, TaskPair>
  for (const t of ALL_TYPES) {
    undoneSigs[t] = createSignal<readonly TaskInfo[]>([])
    doneSigs[t] = createSignal<readonly TaskInfo[]>([])
  }
  const [err, setErr] = createSignal<string | null>(null)

  async function refreshDoneInternal(types: readonly TaskType[], keepErr: boolean): Promise<void> {
    if (!types.length) return
    const who = deps.account()
    const results = await Promise.all(types.map((t) => deps.list(t, 'done')))
    if (deps.account() !== who) return
    let firstErr: string | null = null
    batch(() => {
      for (let i = 0; i < types.length; i++) {
        const res = results[i]!
        if (res.code === 200) doneSigs[types[i]!][1](res.data ?? [])
        else if (res.code !== -1 && firstErr === null) firstErr = res.message
      }
      if (!keepErr || firstErr !== null) setErr(firstErr)
    })
  }

  async function refreshDone(types: readonly TaskType[]): Promise<void> {
    await refreshDoneInternal(types, false)
  }

  async function refreshUndone(types: readonly TaskType[], o?: { done?: boolean }): Promise<void> {
    if (!types.length) return
    const who = deps.account()
    const results = await Promise.all(types.map((t) => deps.list(t, 'undone')))
    if (deps.account() !== who) return
    let firstErr: string | null = null
    const needDone: TaskType[] = []
    batch(() => {
      for (let i = 0; i < types.length; i++) {
        const type = types[i]!
        const res = results[i]!
        if (res.code === 200) {
          const next = res.data ?? []
          if (o?.done) {
            const prevUndone = undoneSigs[type][0]()
            const prevDone = doneSigs[type][0]()
            const nextIds = new Set(next.map((x) => x.id))
            if (prevUndone.some((x) => !nextIds.has(x.id)) || prevDone.some((x) => nextIds.has(x.id))) {
              needDone.push(type)
            }
          }
          undoneSigs[type][1](next)
        } else if (res.code !== -1 && firstErr === null) {
          firstErr = res.message
        }
      }
      setErr(firstErr)
    })
    if (needDone.length) await refreshDoneInternal(needDone, firstErr !== null)
  }

  function running(types: readonly TaskType[] = ALL_TYPES): number {
    let n = 0
    for (const t of types) n += runningCount(undoneSigs[t][0]())
    return n
  }

  function reset(): void {
    batch(() => {
      for (const t of ALL_TYPES) {
        undoneSigs[t][1]([])
        doneSigs[t][1]([])
      }
      setErr(null)
    })
  }

  return {
    undone: (t) => undoneSigs[t][0](),
    done: (t) => doneSigs[t][0](),
    error: err,
    refreshUndone,
    refreshDone,
    running,
    reset,
  }
}

export const tasks: TaskStore = createTaskStore({ list: (t, w) => taskList(t, w), account })
onAccountReset(tasks.reset)

export const pollAllowed = (): boolean => !!account() && !isGuest() && !relogin()

export const transferBadge = (): number => tasks.running() + uploadQueue.activeCount()

let watchers = 0

export function startTaskBadge(o?: { doc?: Visibility }): () => void {
  return startPolling(
    () => (watchers > 0 ? Promise.resolve() : tasks.refreshUndone(ALL_TYPES)),
    10_000,
    { allowed: pollAllowed, doc: o?.doc },
  )
}

export function watchTasks(types: () => readonly TaskType[], o?: { doc?: Visibility }): () => void {
  watchers++
  const stopCur = startPolling(() => tasks.refreshUndone(types(), { done: true }), 2000, {
    allowed: pollAllowed,
    doc: o?.doc,
  })
  const stopOther = startPolling(
    () => {
      const cur = types()
      const rest = ALL_TYPES.filter((t) => !cur.includes(t))
      return rest.length ? tasks.refreshUndone(rest) : Promise.resolve()
    },
    10_000,
    { allowed: pollAllowed, doc: o?.doc },
  )
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    watchers--
    stopCur()
    stopOther()
  }
}

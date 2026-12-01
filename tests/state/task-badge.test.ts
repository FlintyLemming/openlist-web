import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TaskInfo, TaskType } from '~/api/task'
import type { Visibility } from '~/state/poll'

const mockState = vi.hoisted(() => ({
  taskList: vi.fn(),
  account: '1\nadmin\n/',
  guest: false,
  relogin: false,
  activeUploads: 2,
}))

vi.mock('~/api/task', async (orig) => ({
  ...(await orig<object>()),
  taskList: (...a: unknown[]) => mockState.taskList(...a),
}))
vi.mock('~/state/session', async (orig) => ({
  ...(await orig<object>()),
  account: () => mockState.account,
  isGuest: () => mockState.guest,
  relogin: () => mockState.relogin,
}))
vi.mock('~/state/uploads', async (orig) => {
  const m = await orig<typeof import('~/state/uploads')>()
  return {
    ...m,
    uploadQueue: { ...m.uploadQueue, activeCount: () => mockState.activeUploads },
  }
})

import { ALL_TYPES } from '~/lib/task-state'
import { startTaskBadge, tasks, transferBadge, watchTasks } from '~/state/tasks'

const T = (id: string, state: number): TaskInfo => ({
  id,
  name: id,
  creator: 'admin',
  creator_role: 2,
  state,
  status: '',
  progress: 0,
  start_time: null,
  end_time: null,
  total_bytes: 0,
  error: '',
})
const ok = <T,>(data: T) => ({ code: 200, message: 'success', data })

function fakeDoc(): Visibility {
  return {
    visibilityState: 'visible',
    addEventListener() {},
    removeEventListener() {},
  }
}

describe('task badge & watchers', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mockState.account = '1\nadmin\n/'
    mockState.guest = false
    mockState.relogin = false
    mockState.activeUploads = 2
    mockState.taskList.mockReset()
    mockState.taskList.mockResolvedValue(ok([]))
    tasks.reset()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('the badge is in-progress tasks plus active local uploads', async () => {
    mockState.taskList.mockResolvedValueOnce(ok([T('a', 1), T('b', 0), T('c', 7)]))
    await tasks.refreshUndone(['copy'])
    expect(transferBadge()).toBe(4)
  })

  it("polls every type's undone every 10 s", async () => {
    const stop = startTaskBadge({ doc: fakeDoc() })
    await vi.advanceTimersByTimeAsync(0)
    expect(mockState.taskList).toHaveBeenCalledTimes(ALL_TYPES.length)
    for (const type of ALL_TYPES) expect(mockState.taskList).toHaveBeenCalledWith(type, 'undone')
    expect(mockState.taskList.mock.calls.some((c) => c[1] === 'done')).toBe(false)

    await vi.advanceTimersByTimeAsync(9999)
    expect(mockState.taskList).toHaveBeenCalledTimes(ALL_TYPES.length)
    await vi.advanceTimersByTimeAsync(1)
    expect(mockState.taskList).toHaveBeenCalledTimes(ALL_TYPES.length * 2)
    stop()
  })

  it('never polls for a guest or while signing in again', async () => {
    const doc = fakeDoc()
    for (const setup of [
      () => {
        mockState.guest = true
      },
      () => {
        mockState.guest = false
        mockState.relogin = true
      },
      () => {
        mockState.relogin = false
        mockState.account = ''
      },
    ]) {
      mockState.taskList.mockClear()
      setup()
      const stop = startTaskBadge({ doc })
      await vi.advanceTimersByTimeAsync(30_000)
      expect(mockState.taskList).not.toHaveBeenCalled()
      stop()
    }
  })

  it('steps aside while the transfer page watches', async () => {
    const doc = fakeDoc()
    const stopBadge = startTaskBadge({ doc })
    await vi.advanceTimersByTimeAsync(0)
    mockState.taskList.mockClear()

    const stopWatch = watchTasks(() => ['copy', 'move'] as readonly TaskType[], { doc })
    await vi.advanceTimersByTimeAsync(10_000)

    const callsOf = (type: TaskType, which: 'undone' | 'done') =>
      mockState.taskList.mock.calls.filter((c) => c[0] === type && c[1] === which).length
    expect(callsOf('copy', 'undone')).toBe(6)
    expect(callsOf('move', 'undone')).toBe(6)
    expect(callsOf('upload', 'undone')).toBe(2)

    stopWatch()
    mockState.taskList.mockClear()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(mockState.taskList).toHaveBeenCalledTimes(ALL_TYPES.length)
    stopBadge()
  })
})

import { describe, expect, it, vi } from 'vitest'
import type { TaskInfo, TaskType } from '~/api/task'
import type { UploadItem } from '~/state/uploads'
import type { GroupRow, TaskRow } from '~/pages/transfer/rows'
import { allows, picked, runClear, runOp } from '~/pages/transfer/taskOps'

const T = (id: string, state: number): TaskInfo => ({
  id,
  name: 'x',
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
const row = (type: TaskType, id: string, state: number): TaskRow => ({
  kind: 'task',
  key: `${type}:${id}`,
  type,
  task: T(id, state),
  parsed: { kind: 'raw', name: 'x' },
  name: 'x',
  icon: 'other',
  dest: { text: '', path: null },
  url: null,
})

let items: Pick<UploadItem, 'id' | 'status'>[] = []
const deps = () => ({
  some: vi.fn(async (..._a: unknown[]) => ({ code: 200, message: '', data: {} as Record<string, string> | null })),
  clear: vi.fn(async (..._a: unknown[]) => ({ code: 200, message: '', data: null })),
  queue: {
    retry: vi.fn(),
    cancel: vi.fn(),
    remove: vi.fn(),
    clearFinished: vi.fn(),
    uploads: () => items as UploadItem[],
  },
  uploadOpts: () => ({ overwrite: false, asTask: true }),
})

describe('taskOps', () => {
  it('splits a mixed selection by type and acts only on eligible tasks', async () => {
    const p = {
      tasks: [row('copy', 'a', 7), row('copy', 'b', 1), row('move', 'c', 7), row('offline_download', 'd', 2)],
      local: [],
    }
    const d = deps()
    expect(await runOp('retry', p, d)).toEqual({ done: 2, skipped: 2, errors: [] })
    expect(d.some.mock.calls).toEqual([
      ['copy', 'retry', ['a']],
      ['move', 'retry', ['c']],
    ])
    d.some.mockClear()
    expect(await runOp('delete', p, d)).toEqual({ done: 3, skipped: 1, errors: [] })
    expect(d.some.mock.calls).toEqual([
      ['copy', 'delete', ['a']],
      ['move', 'delete', ['c']],
      ['offline_download', 'delete', ['d']],
    ])
    d.some.mockClear()
    expect(await runOp('cancel', p, d)).toEqual({ done: 1, skipped: 3, errors: [] })
    expect(d.some.mock.calls).toEqual([['copy', 'cancel', ['b']]])
    expect([
      allows('retry', { tasks: [row('copy', 'b', 1)], local: [] }, d),
      allows('cancel', { tasks: [row('copy', 'b', 1)], local: [] }, d),
    ]).toEqual([false, true])
  })

  it('reports per-task and whole-request failures', async () => {
    const d = deps()
    d.some.mockResolvedValueOnce({ code: 200, message: '', data: { a: 'task not found' } })
    expect(await runOp('retry', { tasks: [row('copy', 'a', 7), row('copy', 'e', 7)], local: [] }, d)).toEqual({
      done: 1,
      skipped: 0,
      errors: ['task not found'],
    })
    d.some.mockResolvedValueOnce({ code: 500, message: 'boom', data: null })
    expect(await runOp('retry', { tasks: [row('copy', 'a', 7)], local: [] }, d)).toEqual({
      done: 0,
      skipped: 0,
      errors: ['boom'],
    })
  })

  it('acts on a group through its members', () => {
    const g: GroupRow = {
      kind: 'group',
      key: 'group:u',
      name: 'g',
      state: 7,
      done: 1,
      total: 2,
      dest: { text: '', path: null },
      members: [row('offline_download_transfer', 'm1', 7), row('offline_download_transfer', 'm2', 2)],
    }
    expect(picked([g, row('copy', 'a', 1)], new Set(['group:u'])).tasks.map((t) => t.key)).toEqual([
      'offline_download_transfer:m1',
      'offline_download_transfer:m2',
    ])
  })

  it('local uploads: retry failed or canceled ones, cancel active ones, delete finished ones', async () => {
    items = [
      { id: 'up1', status: 'error' },
      { id: 'up2', status: 'uploading' },
      { id: 'up3', status: 'done' },
      { id: 'up4', status: 'canceled' },
    ]
    const p = { tasks: [], local: ['up1', 'up2', 'up3', 'up4'] }
    const d = deps()
    expect(await runOp('retry', p, d)).toEqual({ done: 2, skipped: 2, errors: [] })
    expect(d.queue.retry.mock.calls).toEqual([
      ['up1', { overwrite: false, asTask: true }],
      ['up4', { overwrite: false, asTask: true }],
    ])
    await runOp('cancel', p, d)
    expect(d.queue.cancel.mock.calls).toEqual([['up2']])
    await runOp('delete', p, d)
    expect(d.queue.remove.mock.calls).toEqual([['up1'], ['up3'], ['up4']])
  })

  it('clears within the current category: succeeded tasks, then the canceled ones 已完成 shows; local done and canceled too', async () => {
    items = [
      { id: 'up9', status: 'canceled' },
      { id: 'up8', status: 'error' },
    ]
    const d = deps()
    await runClear('clear_succeeded', 'copy', [row('copy', 'e', 4), row('move', 'f', 2), row('copy', 'g', 7)], d)
    expect(d.clear.mock.calls).toEqual([
      ['copy', 'clear_succeeded'],
      ['move', 'clear_succeeded'],
    ])
    expect(d.some.mock.calls).toEqual([['copy', 'delete', ['e']]])
    d.clear.mockClear()
    await runClear('clear_done', 'offline', [], d)
    expect(d.clear.mock.calls).toEqual([
      ['offline_download', 'clear_done'],
      ['offline_download_transfer', 'clear_done'],
    ])
    await runClear('clear_succeeded', 'upload', [{ kind: 'local', key: 'local:up9', id: 'up9' }], d)
    expect(d.queue.clearFinished).toHaveBeenCalled()
    expect(d.queue.remove).toHaveBeenCalledWith('up9')
    await runClear('retry_failed', 'upload', [{ kind: 'local', key: 'local:up8', id: 'up8' }], d)
    expect(d.clear).toHaveBeenLastCalledWith('upload', 'retry_failed')
    expect(d.queue.retry).toHaveBeenCalledWith('up8', { overwrite: false, asTask: true })
  })
})

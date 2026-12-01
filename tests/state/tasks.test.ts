import { describe, expect, it, vi } from 'vitest'
import type { TaskInfo, TaskType } from '~/api/task'
import { createTaskStore } from '~/state/tasks'

const T = (id: string, state: number): TaskInfo => ({
  id,
  name: `copy [/m](/${id}) to [/m](/d)`,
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

describe('createTaskStore', () => {
  it('counts in-progress states only (0 1 3 8 9), across types', async () => {
    const list = vi.fn(async (type: TaskType) =>
      ok(type === 'copy' ? [T('a', 0), T('b', 1), T('c', 5)] : [T('d', 3), T('e', 6), T('f', 8), T('g', 9)]),
    )
    const s = createTaskStore({ list, account: () => 'u' })
    await s.refreshUndone(['copy', 'upload'])
    expect(s.running()).toBe(5)
    expect(s.running(['copy'])).toBe(2)
    expect(list).toHaveBeenCalledWith('copy', 'undone')
    expect(list).toHaveBeenCalledWith('upload', 'undone')
  })

  it('keeps the last list when a refresh fails, says why, and takes null as empty', async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce(ok([T('a', 1)]))
      .mockResolvedValueOnce({ code: 500, message: 'boom', data: null })
      .mockResolvedValueOnce(ok(null))
    const s = createTaskStore({ list, account: () => 'u' })
    await s.refreshUndone(['copy'])
    await s.refreshUndone(['copy'])
    expect(s.undone('copy').map((t) => t.id)).toEqual(['a'])
    expect(s.error()).toBe('boom')
    await s.refreshUndone(['copy'])
    expect(s.undone('copy')).toEqual([])
    expect(s.error()).toBeNull()
  })

  it('fetches a type’s done list once one of its tasks left undone, only when asked to', async () => {
    const list = vi.fn(async (_t: TaskType, which: 'undone' | 'done') => ok(which === 'done' ? [T('a', 2)] : []))
    list.mockResolvedValueOnce(ok([T('a', 1), T('b', 1)])).mockResolvedValueOnce(ok([T('b', 1)]))
    const s = createTaskStore({ list, account: () => 'u' })
    await s.refreshUndone(['copy'], { done: true })
    expect(list).not.toHaveBeenCalledWith('copy', 'done')
    await s.refreshUndone(['copy'], { done: true })
    expect(list).toHaveBeenCalledWith('copy', 'done')
    expect(s.done('copy').map((t) => t.id)).toEqual(['a'])
  })

  it('fetches done again when a finished task is back in undone (retried elsewhere)', async () => {
    let done = [T('a', 7)]
    const list = vi.fn(async (_t: TaskType, which: 'undone' | 'done') => ok(which === 'done' ? done : [T('a', 1)]))
    const s = createTaskStore({ list, account: () => 'u' })
    await s.refreshDone(['copy'])
    done = []
    await s.refreshUndone(['copy'], { done: true })
    expect(list).toHaveBeenLastCalledWith('copy', 'done')
    expect(s.done('copy')).toEqual([])
  })

  it('drops answers that arrive after the account changed', async () => {
    let who = 'u1'
    let release!: (v: unknown) => void
    const s = createTaskStore({
      list: vi.fn(() => new Promise((r) => (release = r))) as never,
      account: () => who,
    })
    const p = s.refreshUndone(['copy'])
    who = 'u2'
    release(ok([T('a', 1)]))
    await p
    expect(s.undone('copy')).toEqual([])
  })

  it('reset empties every list and the error', async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce(ok([T('a', 1)]))
      .mockResolvedValueOnce(ok([T('b', 2)]))
      .mockResolvedValueOnce({ code: 500, message: 'err', data: null })
    const s = createTaskStore({ list, account: () => 'u' })
    await s.refreshUndone(['copy'])
    await s.refreshDone(['copy'])
    await s.refreshUndone(['upload'])
    expect(s.undone('copy')).toHaveLength(1)
    expect(s.done('copy')).toHaveLength(1)
    expect(s.error()).toBe('err')
    s.reset()
    expect(s.undone('copy')).toEqual([])
    expect(s.done('copy')).toEqual([])
    expect(s.running()).toBe(0)
    expect(s.error()).toBeNull()
  })
})

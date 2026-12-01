import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
vi.mock('~/api/http', () => ({
  request: (...a: unknown[]) => request(...a),
}))

import { taskAct, taskActSome, taskClear, taskInfo, taskList } from '~/api/task'

beforeEach(() => {
  request.mockReset()
  request.mockResolvedValue({ code: 200, message: 'success', data: null })
})

describe('task api', () => {
  it('lists, acts and clears per type', async () => {
    await taskList('copy', 'undone')
    expect(request).toHaveBeenLastCalledWith('GET', '/task/copy/undone', {})
    const ac = new AbortController()
    await taskList('copy', 'done', ac.signal)
    expect(request).toHaveBeenLastCalledWith('GET', '/task/copy/done', { signal: ac.signal })
    await taskAct('offline_download', 'retry', 'abc')
    expect(request).toHaveBeenLastCalledWith('POST', '/task/offline_download/retry', { query: { tid: 'abc' } })
    await taskActSome('copy', 'delete', ['a', 'b'])
    expect(request).toHaveBeenLastCalledWith('POST', '/task/copy/delete_some', { body: ['a', 'b'] })
    await taskClear('upload', 'clear_succeeded')
    expect(request).toHaveBeenLastCalledWith('POST', '/task/upload/clear_succeeded', {})
    await taskInfo('decompress', 'tid1')
    expect(request).toHaveBeenLastCalledWith('POST', '/task/decompress/info', { query: { tid: 'tid1' } })
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
vi.mock('~/api/http', () => ({
  request: (...a: unknown[]) => request(...a),
  get: vi.fn(),
  post: (path: string, body: unknown, o?: object) => request('POST', path, { ...o, body }),
}))

import * as fsApi from '~/api/fs'
import { taskInfo } from '~/api/task'
import { fsCopy, fsDecompress, fsGet, fsList, fsMove, fsPutText, fsRename, fsSearch } from '~/api/fs'

beforeEach(() => {
  request.mockReset()
  request.mockResolvedValue({ code: 200, message: 'success', data: null })
})

describe('fs api', () => {
  it('fsCopy maps merge conflict', async () => {
    await fsCopy({ srcDir: '/a', dstDir: '/b', names: ['x'], conflict: 'merge' })
    expect(request).toHaveBeenCalledWith('POST', '/fs/copy', {
      body: { src_dir: '/a', dst_dir: '/b', names: ['x'], overwrite: false, skip_existing: false, merge: true },
    })
  })

  it('fsMove maps skip conflict', async () => {
    await fsMove({ srcDir: '/a', dstDir: '/b', names: ['x'], conflict: 'skip' })
    expect(request).toHaveBeenCalledWith('POST', '/fs/move', {
      body: { src_dir: '/a', dst_dir: '/b', names: ['x'], overwrite: false, skip_existing: true, merge: false },
    })
  })

  it('fsRename never overwrites (the batch endpoint, which does, is gone)', async () => {
    await fsRename('/a/1.txt', '2.txt')
    expect(request).toHaveBeenCalledWith('POST', '/fs/rename', { body: { path: '/a/1.txt', name: '2.txt', overwrite: false } })
    expect('fsBatchRename' in fsApi).toBe(false)
  })

  it('taskInfo asks for one task by id', async () => {
    await taskInfo('decompress', 'a b')
    expect(request).toHaveBeenCalledWith('POST', '/task/decompress/info', { query: { tid: 'a b' } })
  })

  it('fsList sends defaults and the signal', async () => {
    const ac = new AbortController()
    await fsList({ path: '/a', perPage: 0 }, ac.signal)
    expect(request).toHaveBeenCalledWith('POST', '/fs/list', {
      body: { path: '/a', password: '', page: 1, per_page: 0, refresh: false },
      signal: ac.signal,
    })
  })

  it('fsList asks again without refresh when the server refuses to refresh', async () => {
    const ac = new AbortController()
    const second = { code: 200, message: 'success', data: { content: [], total: 0 } }
    request
      .mockResolvedValueOnce({ code: 403, message: 'Refresh without permission', data: null })
      .mockResolvedValueOnce(second)
    await expect(fsList({ path: '/a', refresh: true }, ac.signal)).resolves.toEqual(second)
    expect(request).toHaveBeenCalledTimes(2)
    expect(request).toHaveBeenNthCalledWith(2, 'POST', '/fs/list', {
      body: { path: '/a', password: '', page: 1, per_page: 0, refresh: false },
      signal: ac.signal,
    })

    request.mockReset()
    request.mockResolvedValue({ code: 403, message: 'Refresh without permission', data: null })
    await fsList({ path: '/a', refresh: false })
    expect(request).toHaveBeenCalledTimes(1)

    request.mockReset()
    request.mockResolvedValue({ code: 403, message: 'password is incorrect or you have no permission', data: null })
    await fsList({ path: '/a', refresh: true })
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('requests Aliyun transcoding with the password and cancellation signal', async () => {
    const ctrl = new AbortController()
    await fsApi.fsVideoPreview('/视频/a.mp4', 'folder-password', ctrl.signal)
    expect(request).toHaveBeenCalledWith('POST', '/fs/other', {
      body: { path: '/视频/a.mp4', password: 'folder-password', method: 'video_preview' },
      signal: ctrl.signal,
    })
  })

  it('fsDecompress', async () => {
    await fsDecompress({ srcDir: '/a', dstDir: '/b', names: ['x.zip'], archivePass: 'p', putIntoNewDir: true, overwrite: false })
    expect(request).toHaveBeenCalledWith('POST', '/fs/archive/decompress', {
      body: {
        src_dir: '/a', dst_dir: '/b', name: ['x.zip'], archive_pass: 'p', inner_path: '/',
        cache_full: true, put_into_new_dir: true, overwrite: false,
      },
    })
  })

  it('fsSearch', async () => {
    await fsSearch({ parent: '/a', keywords: 'k', page: 2, perPage: 50 })
    expect(request).toHaveBeenCalledWith('POST', '/fs/search', {
      body: { parent: '/a', keywords: 'k', scope: 0, page: 2, per_page: 50, password: '' },
    })
  })

  it('fsPutText encodes the path header', async () => {
    await fsPutText('/a/新 建.txt', 'hi', { overwrite: true })
    expect(request).toHaveBeenCalledWith('PUT', '/fs/put', {
      headers: {
        'File-Path': '%2Fa%2F%E6%96%B0%20%E5%BB%BA.txt',
        Overwrite: 'true',
        'Content-Type': 'text/plain; charset=utf-8',
        Password: '',
      },
      body: 'hi',
    })
  })

  it('fsList and fsGet pass anonymous through (including the 403 refresh retry)', async () => {
    await fsList({ path: '/@s/x' }, undefined, { anonymous: true })
    expect(request).toHaveBeenLastCalledWith('POST', '/fs/list', {
      body: { path: '/@s/x', password: '', page: 1, per_page: 0, refresh: false },
      anonymous: true,
    })

    request
      .mockResolvedValueOnce({ code: 403, message: 'Refresh without permission', data: null })
      .mockResolvedValueOnce({ code: 200, message: 'success', data: { content: [], total: 0, readme: '', header: '', write: false, provider: '' } })
    await fsList({ path: '/@s/x', refresh: true }, undefined, { anonymous: true })
    expect(request).toHaveBeenLastCalledWith('POST', '/fs/list', {
      body: { path: '/@s/x', password: '', page: 1, per_page: 0, refresh: false },
      anonymous: true,
    })

    await fsGet('/@s/x', 'c', undefined, { anonymous: true })
    expect(request).toHaveBeenLastCalledWith('POST', '/fs/get', {
      body: { path: '/@s/x', password: 'c' },
      anonymous: true,
    })
  })
})

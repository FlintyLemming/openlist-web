import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.fn()
vi.mock('~/api/http', () => ({
  request: (...a: unknown[]) => request(...a),
}))

import { addOfflineDownload, offlineTools } from '~/api/offline'

beforeEach(() => {
  request.mockReset().mockResolvedValue({ code: 200, message: 'success', data: null })
})

describe('offline download api', () => {
  it('queries available tools and adds offline downloads', async () => {
    await offlineTools('/本地存储/下载')
    expect(request).toHaveBeenLastCalledWith('GET', '/public/offline_download_tools', { query: { path: '/本地存储/下载' } })
    const ac = new AbortController()
    await offlineTools('/a', ac.signal)
    expect(request).toHaveBeenLastCalledWith('GET', '/public/offline_download_tools', {
      query: { path: '/a' },
      signal: ac.signal,
    })
    await offlineTools()
    expect(request).toHaveBeenLastCalledWith('GET', '/public/offline_download_tools', {})
    await addOfflineDownload({ path: '/下载', urls: ['http://h/a'], tool: 'SimpleHttp', policy: 'delete_never' })
    expect(request).toHaveBeenLastCalledWith('POST', '/fs/add_offline_download', {
      body: { path: '/下载', urls: ['http://h/a'], tool: 'SimpleHttp', delete_policy: 'delete_never' },
    })
  })
})

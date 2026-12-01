import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchOk, HttpError } from '~/api/raw'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchOk', () => {
  it('turns a network failure into common.network_error with the original error as cause', async () => {
    const orig = new TypeError('Failed to fetch')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(orig))
    const p = fetchOk('http://example.com/p/a.txt')
    await expect(p).rejects.toThrow('无法连接到服务器')
    await expect(p).rejects.toMatchObject({ message: '无法连接到服务器', cause: orig })
  })

  it('throws HttpError with the status code on non-2xx responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('denied', { status: 403 })))
    const p = fetchOk('http://example.com/p/a.txt')
    await expect(p).rejects.toBeInstanceOf(HttpError)
    await expect(p).rejects.toMatchObject({ status: 403, message: 'HTTP 403' })
  })

  it('returns the Response on 2xx', async () => {
    const res = new Response('hello', { status: 200 })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res))
    await expect(fetchOk('http://example.com/p/a.txt')).resolves.toBe(res)
  })

  it('rethrows AbortError unchanged when aborted', async () => {
    const ctrl = new AbortController()
    const abortErr = new DOMException('aborted', 'AbortError')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abortErr))
    ctrl.abort()
    await expect(fetchOk('http://example.com/p/a.txt', { signal: ctrl.signal })).rejects.toBe(abortErr)
  })
})

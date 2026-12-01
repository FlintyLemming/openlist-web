import { beforeEach, expect, it, vi } from 'vitest'
import { configureHttp, get, post, request } from '~/api/http'

let token = ''
const onUnauthorized = vi.fn()
const fetchMock = vi.fn()

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

beforeEach(() => {
  token = ''
  onUnauthorized.mockReset()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.useRealTimers()
  configureHttp({ apiBase: 'http://h', getToken: () => token, onUnauthorized })
})

it('returns the envelope from a JSON body', async () => {
  fetchMock.mockResolvedValue(json({ code: 200, message: 'success', data: { a: 1 } }))
  expect(await get('/x')).toEqual({ code: 200, message: 'success', data: { a: 1 } })
})

it('uses the envelope code when HTTP status is also an error', async () => {
  const msg = 'password is incorrect or you have no permission'
  fetchMock.mockResolvedValue(json({ code: 403, message: msg, data: null }, 403))
  const r = await get('/x')
  expect(r.code).toBe(403)
  expect(r.message).toBe(msg)
})

it('maps a non-JSON 502 to code 502', async () => {
  fetchMock.mockResolvedValue(new Response('<html>bad gateway</html>', { status: 502 }))
  const r = await get('/x')
  expect(r.code).toBe(502)
  expect(r.data).toBeNull()
})

it('maps a network failure to code 0 with a translated message, keeping the browser error as the cause', async () => {
  const err = new TypeError('Failed to fetch')
  fetchMock.mockRejectedValue(err)
  const r = await get('/x')
  expect(r.code).toBe(0)
  expect(r.message).toBe('无法连接到服务器') // not the browser's English "Failed to fetch" inside the UI
  expect(r.cause).toBe(err)
  fetchMock.mockResolvedValue({ text: () => Promise.reject(new TypeError('network error')), status: 200 })
  expect((await get('/x')).message).toBe('无法连接到服务器') // the connection dropped while the body was read
})

it('says the same in English', async () => {
  const { setLocale } = await import('~/i18n')
  await setLocale('en')
  try {
    fetchMock.mockRejectedValue(new TypeError('NetworkError when attempting to fetch resource.'))
    expect((await get('/x')).message).toBe('Can’t reach the server')
  } finally {
    await setLocale('zh-CN')
  }
})

it('maps an abort to code -1', async () => {
  fetchMock.mockImplementation((_u: string, init: RequestInit) =>
    init.signal?.aborted ? Promise.reject(new DOMException('aborted', 'AbortError')) : Promise.resolve(json({ code: 200, message: '', data: null })),
  )
  const ctrl = new AbortController()
  ctrl.abort()
  expect((await get('/x', { signal: ctrl.signal })).code).toBe(-1)
})

it('sends the raw token as Authorization', async () => {
  fetchMock.mockImplementation(() => Promise.resolve(json({ code: 200, message: '', data: null })))
  token = 'abc'
  await get('/x')
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('abc')
  token = ''
  await get('/x')
  expect(fetchMock.mock.calls[1][1].headers).not.toHaveProperty('Authorization')
})

it('serializes query and skips undefined', async () => {
  fetchMock.mockResolvedValue(json({ code: 200, message: '', data: null }))
  await get('/x', { query: { a: 1, b: undefined, c: true } })
  expect(fetchMock.mock.calls[0][0]).toBe('http://h/api/x?a=1&c=true')
})

it('does not JSON-encode FormData, Blob or string bodies', async () => {
  fetchMock.mockImplementation(() => Promise.resolve(json({ code: 200, message: '', data: null })))
  const bodies = [new FormData(), new Blob(['x']), 'raw']
  for (const b of bodies) await request('PUT', '/x', { body: b })
  bodies.forEach((b, i) => {
    const init = fetchMock.mock.calls[i][1]
    expect(init.body).toBe(b)
    expect(init.headers).not.toHaveProperty('Content-Type')
  })
  await post('/x', { a: 1 })
  const init = fetchMock.mock.calls[3][1]
  expect(init.body).toBe('{"a":1}')
  expect(init.headers['Content-Type']).toBe('application/json')
})

it('dedupes concurrent 401s', async () => {
  fetchMock.mockImplementation(() => Promise.resolve(json({ code: 401, message: 'expired', data: null }, 401)))
  await Promise.all([get('/a'), get('/b'), get('/c')])
  expect(onUnauthorized).toHaveBeenCalledTimes(1)
})

it('does not fire onUnauthorized when skipAuthRedirect is set', async () => {
  fetchMock.mockImplementation(() => Promise.resolve(json({ code: 401, message: 'bad', data: null }, 401)))
  await get('/a', { skipAuthRedirect: true })
  expect(onUnauthorized).not.toHaveBeenCalled()
})

it('maps a body read network error after a 200 to code 0', async () => {
  const res = new Response('{}', { status: 200 })
  vi.spyOn(res, 'text').mockRejectedValue(new TypeError('network error'))
  fetchMock.mockResolvedValue(res)
  const r = await get('/x')
  expect(r.code).toBe(0)
  expect(r.data).toBeNull()
})

it('maps an abort during body read to code -1', async () => {
  const ctrl = new AbortController()
  const res = new Response('{}', { status: 200 })
  vi.spyOn(res, 'text').mockImplementation(() => {
    ctrl.abort()
    return Promise.reject(new DOMException('aborted', 'AbortError'))
  })
  fetchMock.mockResolvedValue(res)
  expect((await get('/x', { signal: ctrl.signal })).code).toBe(-1)
})

it('maps fetch rejecting with a custom abort reason to code -1', async () => {
  const ctrl = new AbortController()
  fetchMock.mockImplementation((_u: string, init: RequestInit) => {
    ctrl.abort('custom reason')
    return Promise.reject(init.signal?.reason)
  })
  expect((await get('/x', { signal: ctrl.signal })).code).toBe(-1)
})

it('words a non-JSON answer in the UI language: never empty, never the proxy text in English (F47, F51)', async () => {
  fetchMock.mockResolvedValue(new Response('<html>502</html>', { status: 502 })) // HTTP/2: no reason phrase
  const h2 = await get('/x')
  expect(h2).toMatchObject({ code: 502, message: '请求失败（HTTP 502）' })
  fetchMock.mockResolvedValue(new Response('<html>502</html>', { status: 502, statusText: 'Bad Gateway' }))
  const h1 = await get('/x')
  expect(h1.message).toBe('请求失败（HTTP 502）')
  expect(h1.cause).toBe('Bad Gateway')
})

it('treats the SPA page an unknown route returns (HTML with 200) as a failure', async () => {
  fetchMock.mockResolvedValue(new Response('<!doctype html><html></html>', { status: 200 }))
  expect(await get('/task/merge/undone')).toMatchObject({ code: 502, message: '服务器返回了无法识别的内容', data: null })
})

it('treats JSON that is not an envelope as a failure', async () => {
  fetchMock.mockResolvedValue(new Response('{}', { status: 200 }))
  expect((await get('/x')).code).toBe(502)
  fetchMock.mockResolvedValue(new Response('[1]', { status: 200 }))
  expect((await get('/x')).code).toBe(502)
})

it('sends no token and never signs out on an anonymous request (share pages)', async () => {
  token = 'stale'
  fetchMock.mockResolvedValue(json({ code: 401, message: 'token is invalidated', data: null }, 200))
  const r = await post('/fs/list', { path: '/@s/x' }, { anonymous: true })
  expect((fetchMock.mock.calls[0]![1] as RequestInit).headers).not.toHaveProperty('Authorization')
  expect(onUnauthorized).not.toHaveBeenCalled()
  expect(r.code).toBe(401)
})

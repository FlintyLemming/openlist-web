import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('~/state/session', () => ({ token: () => 'tok-123' }))

import { createMeter, streamUpload, UploadError, type UploadHooks } from '~/api/upload'

class FakeXHR {
  static last: FakeXHR
  method = ''
  url = ''
  headers: Record<string, string> = {}
  body: unknown
  status = 0
  responseText = ''
  aborted = false
  upload: { onprogress: ((e: { loaded: number; total: number }) => void) | null } = { onprogress: null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  constructor() {
    FakeXHR.last = this
  }
  open(method: string, url: string) {
    this.method = method
    this.url = url
  }
  setRequestHeader(k: string, v: string) {
    this.headers[k] = v
  }
  send(body: unknown) {
    this.body = body
  }
  abort() {
    this.aborted = true
    this.onabort?.()
  }
  respond(status: number, text: string) {
    this.status = status
    this.responseText = text
    this.onload?.()
  }
}

const hooks = (signal = new AbortController().signal) => ({ onProgress: vi.fn(), onStatus: vi.fn(), signal }) satisfies UploadHooks
const opts = { overwrite: false, asTask: true, password: 'pw' }

beforeEach(() => vi.stubGlobal('XMLHttpRequest', FakeXHR))
afterEach(() => vi.unstubAllGlobals())

describe('streamUpload', () => {
  it('sends the expected headers', async () => {
    const file = new File(['hello'], 'a b#.txt', { type: 'text/plain', lastModified: 1700000000000 })
    const p = streamUpload(file, '/本地存储/a b#.txt', opts, hooks())
    const x = FakeXHR.last
    expect(x.method).toBe('PUT')
    expect(x.url).toMatch(/\/api\/fs\/put$/)
    expect(x.headers).toEqual({
      Authorization: 'tok-123',
      'File-Path': '%2F%E6%9C%AC%E5%9C%B0%E5%AD%98%E5%82%A8%2Fa%20b%23.txt',
      'As-Task': 'true',
      'Content-Type': 'text/plain',
      'Last-Modified': '1700000000000',
      Password: 'pw',
      Overwrite: 'false',
    })
    expect(x.body).toBe(file)
    x.respond(200, '{"code":200,"message":"success","data":null}')
    await expect(p).resolves.toBeUndefined()
  })

  it('throws the backend message', async () => {
    const p = streamUpload(new File(['x'], 'x.bin'), '/d/x.bin', opts, hooks())
    expect(FakeXHR.last.headers['Content-Type']).toBe('application/octet-stream')
    FakeXHR.last.respond(200, '{"code":500,"message":"no space"}')
    await expect(p).rejects.toThrow('no space')
  })

  it('throws a typed UploadError with common.http_error when the response has no backend message', async () => {
    const p = streamUpload(new File(['x'], 'x.bin'), '/d/x.bin', opts, hooks())
    FakeXHR.last.respond(502, 'Bad Gateway')
    const err = await p.catch((e: unknown) => e)
    expect(err).toBeInstanceOf(UploadError)
    expect((err as UploadError).key).toBe('common.http_error')
    expect((err as UploadError).params).toEqual({ status: 502 })
  })

  it('reports progress and switches to backending once the body is sent', async () => {
    const h = hooks()
    const p = streamUpload(new File(['0123456789'], 'x.bin'), '/d/x.bin', opts, h)
    const x = FakeXHR.last
    x.upload.onprogress!({ loaded: 5, total: 10 })
    expect(h.onProgress).toHaveBeenLastCalledWith(50, 0)
    expect(h.onStatus).not.toHaveBeenCalledWith('backending')
    x.upload.onprogress!({ loaded: 10, total: 10 })
    expect(h.onProgress).toHaveBeenLastCalledWith(100, 0)
    expect(h.onStatus).toHaveBeenLastCalledWith('backending')
    x.respond(200, '{"code":200,"message":"success","data":null}')
    await p
  })

  it('aborts the request when the signal fires', async () => {
    const ac = new AbortController()
    const p = streamUpload(new File(['x'], 'x.bin'), '/d/x.bin', opts, hooks(ac.signal))
    ac.abort()
    expect(FakeXHR.last.aborted).toBe(true)
    const err = await p.catch((e: unknown) => e)
    expect((err as Error).name).toBe('AbortError')
  })
})

describe('createMeter', () => {
  it('keeps the high-water mark and smooths speed over 1-second windows', () => {
    let now = 0
    const meter = createMeter(1000, 0, () => now)
    expect(meter(100)).toEqual([10, 0])
    now = 1000
    expect(meter(300)).toEqual([30, 300]) // first window: 300 B in 1 s
    now = 1500
    expect(meter(200)).toEqual([30, 300]) // a resent chunk dropped bytes: progress plateaus
    now = 2000
    const [percent, speed] = meter(400)
    expect(percent).toBe(40)
    expect(speed).toBeCloseTo(0.3 * 100 + 0.7 * 300) // α = 0.3 against the previous window
  })

  it('reads 0 after a second in which nothing was sent, then restarts from the next window', () => {
    let now = 0
    const meter = createMeter(1000, 0, () => now)
    now = 1000
    expect(meter(300)[1]).toBe(300)
    now = 2000
    expect(meter(300)[1]).toBe(0) // stalled (offline, a chunk being retried)
    now = 3000
    expect(meter(500)[1]).toBe(200)
  })
})

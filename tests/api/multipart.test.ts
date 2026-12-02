import { describe, expect, it, vi } from 'vitest'
import type { Resp } from '~/api/http'
import { multipartUpload, type MpIo } from '~/api/multipart'
import { UploadError } from '~/api/upload'

const MB = 1024 * 1024
const bigFile = () => new File([new Uint8Array(25 * MB)], 'big.bin')
const opts = { overwrite: false, asTask: false, password: '', chunkMB: 10 }
const hooks = (signal = new AbortController().signal) => ({ onProgress: vi.fn(), onStatus: vi.fn(), signal })
const flush = () => new Promise((r) => setTimeout(r, 0))

const snap = (o: object = {}) => ({
  upload_id: 'u1', state: 'receiving', attempt: 0, path: '/d/big.bin', size: 25 * MB, chunk_size: 10 * MB, total_chunks: 3,
  received: [] as [number, number][], received_bytes: 0, frontier: 0, storage_progress: 0, ...o,
})
const ok = (data: unknown): Resp<unknown> => ({ code: 200, message: 'success', data })
type R = Resp<unknown> | undefined

/** An in-memory server: `chunk(idx, attempt)` answers each PUT, `status(n)` the n-th status poll. */
function fakeIo(o: { init?: () => R; chunk?: (idx: number, attempt: number) => R | Promise<R>; complete?: () => R; status?: (n: number) => R } = {}) {
  const posts: { path: string; headers: Record<string, string> }[] = []
  const puts: number[] = []
  let polls = 0
  const io: MpIo = {
    post: async (path, headers) => {
      posts.push({ path, headers })
      if (path === '/fs/multipart/init') return o.init ? o.init() : ok(snap())
      if (path === '/fs/multipart/complete') return o.complete ? o.complete() : ok(snap({ state: 'completed' }))
      return ok(null)
    },
    put: async (_path, headers, body, onProgress) => {
      const idx = Number(headers['X-Chunk-Index'])
      const attempt = puts.filter((i) => i === idx).length
      puts.push(idx)
      onProgress(body.size)
      return o.chunk ? o.chunk(idx, attempt) : ok(snap())
    },
    get: async () => (o.status ? o.status(polls++) : ok(snap())),
    sleep: async () => {},
  }
  return { io, posts, puts, polls: () => polls }
}

describe('multipartUpload', () => {
  it('falls back to stream when init returns data null', async () => {
    const { io, puts } = fakeIo({ init: () => ok(null) })
    const stream = vi.fn(async () => {})
    const f = bigFile()
    const h = hooks()
    await multipartUpload(f, '/d/big.bin', opts, h, io, stream)
    expect(stream).toHaveBeenCalledWith(f, '/d/big.bin', { overwrite: false, asTask: false, password: '' }, h)
    expect(puts).toEqual([])
  })

  it('sends the init headers', async () => {
    const { io, posts } = fakeIo()
    const f = new File([new Uint8Array(25 * MB)], 'big.bin', { type: 'video/mp4', lastModified: 1700000000000 })
    await multipartUpload(f, '/本地存储/a b.bin', { ...opts, overwrite: true, password: 'pw' }, hooks(), io, vi.fn())
    expect(posts[0]).toEqual({
      path: '/fs/multipart/init',
      headers: {
        'File-Path': encodeURIComponent('/本地存储/a b.bin'),
        'X-File-Size': String(25 * MB),
        'X-Chunk-Size': String(10 * MB),
        'Content-Type': 'video/mp4',
        'Last-Modified': '1700000000000',
        Password: 'pw',
        Overwrite: 'true',
      },
    })
  })

  it('uploads only the missing chunks on resume', async () => {
    const { io, puts, posts } = fakeIo({ init: () => ok(snap({ received: [[0, 0]], received_bytes: 10 * MB, total_chunks: 3 })) })
    const h = hooks()
    await multipartUpload(bigFile(), '/d/big.bin', opts, h, io, vi.fn())
    expect([...puts].sort()).toEqual([1, 2])
    expect(posts.map((p) => p.path)).toEqual(['/fs/multipart/init', '/fs/multipart/complete'])
    expect(h.onStatus).toHaveBeenLastCalledWith('backending')
    expect(h.onProgress).toHaveBeenLastCalledWith(100, 0)
  })

  it('retries a chunk after 429 flow control', async () => {
    const { io, puts } = fakeIo({ chunk: (idx, attempt) => (idx === 1 && attempt === 0 ? { code: 429, message: 'window full', data: snap() } : ok(snap())) })
    await expect(multipartUpload(bigFile(), '/d/big.bin', opts, hooks(), io, vi.fn())).resolves.toBeUndefined()
    expect(puts.filter((i) => i === 1)).toHaveLength(2)
  })

  it('fails on a chunk error that is not flow control', async () => {
    const { io } = fakeIo({ chunk: (idx) => (idx === 2 ? { code: 400, message: 'bad chunk', data: snap() } : ok(snap())) })
    await expect(multipartUpload(bigFile(), '/d/big.bin', opts, hooks(), io, vi.fn())).rejects.toThrow('bad chunk')
  })

  it('sends chunk 0 alone first when the session is failed_retriable', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const { io, puts } = fakeIo({
      init: () => ok(snap({ state: 'failed_retriable' })),
      chunk: async (idx) => {
        if (idx === 0) await gate
        return ok(snap())
      },
    })
    const p = multipartUpload(bigFile(), '/d/big.bin', opts, hooks(), io, vi.fn())
    await flush()
    expect(puts).toEqual([0])
    release()
    await p
    expect([...puts].sort()).toEqual([0, 1, 2])
  })

  it('resumes an interrupted multipart session', async () => {
    const { io, polls } = fakeIo({
      complete: () => undefined, // the connection dropped
      status: (n) => ok(snap({ state: n === 0 ? 'receiving' : 'completed' })),
    })
    const h = hooks()
    await expect(multipartUpload(bigFile(), '/d/big.bin', opts, h, io, vi.fn())).resolves.toBeUndefined()
    expect(polls()).toBe(2)
    expect(h.onProgress).toHaveBeenLastCalledWith(100, 0)
  })

  it('finishes as soon as complete answers, without waiting out the poll interval', async () => {
    const { io, polls } = fakeIo()
    io.sleep = () => new Promise(() => {}) // a poll interval that never ends
    await expect(multipartUpload(bigFile(), '/d/big.bin', opts, hooks(), io, vi.fn())).resolves.toBeUndefined()
    expect(polls()).toBe(0)
  })

  it('small files go straight to stream', async () => {
    const { io, posts } = fakeIo()
    const stream = vi.fn(async () => {})
    await multipartUpload(new File([new Uint8Array(5 * MB)], 'small.bin'), '/d/small.bin', opts, hooks(), io, stream)
    expect(stream).toHaveBeenCalledOnce()
    expect(posts).toEqual([])
  })

  it('discards the server session when the upload is canceled', async () => {
    const ac = new AbortController()
    const { io, posts } = fakeIo({
      chunk: (idx) => {
        if (idx !== 0) return ok(snap())
        ac.abort()
        throw new DOMException('aborted', 'AbortError')
      },
    })
    await expect(multipartUpload(bigFile(), '/d/big.bin', opts, hooks(ac.signal), io, vi.fn())).rejects.toThrow()
    expect(posts.at(-1)).toEqual({ path: '/fs/multipart/abort', headers: { 'X-Upload-Id': 'u1' } })
  })

  it('throws UploadError("upload.failed") when a failed session has no server error text', async () => {
    const { io } = fakeIo({
      complete: () => undefined,
      status: () => ok(snap({ state: 'failed_permanent', error: '' })),
    })
    const err = await multipartUpload(bigFile(), '/d/big.bin', opts, hooks(), io, vi.fn()).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(UploadError)
    expect((err as UploadError).key).toBe('upload.failed')
  })

  it('throws UploadError("upload.stalled") after exceeding max flow retries', async () => {
    const { io } = fakeIo({
      chunk: () => ({ code: 429, message: 'window full', data: snap() }),
    })
    const err = await multipartUpload(bigFile(), '/d/big.bin', opts, hooks(), io, vi.fn()).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(UploadError)
    expect((err as UploadError).key).toBe('upload.stalled')
  })
})

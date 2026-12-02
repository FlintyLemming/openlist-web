import { afterEach, describe, expect, it, vi } from 'vitest'
import { NetworkError, UploadError, type UploadHooks, type UploadOpts } from '~/api/upload'
import { setLocale } from '~/i18n'
import { batchDirs, createUploadQueue, MAX_CONCURRENT, uploadErrorText } from '~/state/uploads'

const flush = () => new Promise((r) => setTimeout(r, 0))
const fileOf = (name: string) => new File(['x'], name)
const opts = { overwrite: false, asTask: false }

/** An upload function the test finishes by hand: `done(i)` resolves the i-th call, `fail(i, msg)` rejects it. */
function controllable() {
  const calls: { file: File; dst: string; o: UploadOpts; h: UploadHooks; resolve: () => void; reject: (e: unknown) => void }[] = []
  const uploadFn = vi.fn(
    (file: File, dst: string, o: UploadOpts, h: UploadHooks) =>
      new Promise<void>((resolve, reject) => {
        calls.push({ file, dst, o, h, resolve, reject })
        h.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      }),
  )
  return { calls, uploadFn, done: (i: number) => calls[i]!.resolve(), fail: (i: number, msg: string) => calls[i]!.reject(new Error(msg)) }
}

function setup(passwordFor = (_dir: string) => '') {
  const c = controllable()
  const onFinished = vi.fn()
  const q = createUploadQueue({ uploadFn: c.uploadFn, onFinished, passwordFor })
  return { ...c, onFinished, q }
}

const statuses = (q: ReturnType<typeof createUploadQueue>) => q.uploads().map((u) => u.status)

describe('upload queue', () => {
  it('runs at most two uploads at once', async () => {
    const { q, uploadFn, done } = setup()
    q.enqueue(['a', 'b', 'c', 'd', 'e'].map((n) => ({ file: fileOf(n), relPath: n })), '/d', opts)
    expect(MAX_CONCURRENT).toBe(2)
    expect(statuses(q)).toEqual(['uploading', 'uploading', 'pending', 'pending', 'pending'])
    expect(q.activeCount()).toBe(5)
    done(0)
    await flush()
    expect(statuses(q)).toEqual(['done', 'uploading', 'uploading', 'pending', 'pending'])
    expect(uploadFn).toHaveBeenCalledTimes(3)
    for (let i = 1; i < 5; i++) {
      done(i)
      await flush()
      expect(statuses(q).filter((s) => s === 'uploading').length).toBeLessThanOrEqual(2)
    }
    expect(statuses(q)).toEqual(['done', 'done', 'done', 'done', 'done'])
    expect(q.activeCount()).toBe(0)
  })

  it('cancel aborts the signal and marks canceled', async () => {
    const { q, calls, uploadFn } = setup()
    q.enqueue(['a', 'b', 'c', 'd'].map((n) => ({ file: fileOf(n), relPath: n })), '/d', opts)
    const [a, , , d] = q.uploads().map((u) => u.id)
    q.cancel(d!) // queued: it never starts
    q.cancel(a!) // running: its request is aborted and its slot goes to the next one
    expect(calls[0]!.h.signal.aborted).toBe(true)
    await flush()
    expect(statuses(q)).toEqual(['canceled', 'uploading', 'uploading', 'canceled'])
    expect(uploadFn).toHaveBeenCalledTimes(3)
    expect(q.activeCount()).toBe(2)
  })

  it('retry re-queues a failed item', async () => {
    const { q, calls, uploadFn, fail, done } = setup()
    q.enqueue([{ file: fileOf('a'), relPath: 'a' }], '/d', opts)
    calls[0]!.h.onProgress(40, 1000)
    fail(0, 'no space')
    await flush()
    expect(q.uploads()[0]).toMatchObject({ status: 'error', error: 'no space', speed: 0 })
    q.retry(q.uploads()[0]!.id)
    expect(q.uploads()[0]).toMatchObject({ status: 'uploading', progress: 0 })
    expect(q.uploads()[0]!.error).toBeUndefined()
    expect(uploadFn).toHaveBeenCalledTimes(2)
    expect(calls[1]!.file).toBe(calls[0]!.file)
    done(1)
    await flush()
    expect(statuses(q)).toEqual(['done'])
  })

  it('retry can take new options, e.g. overwrite after "file exists"', async () => {
    const { q, calls, fail } = setup()
    q.enqueue([{ file: fileOf('a'), relPath: 'a' }], '/d', opts)
    fail(0, 'file exists')
    await flush()
    q.retry(q.uploads()[0]!.id, { overwrite: true, asTask: false })
    expect(calls[1]!.o).toEqual({ overwrite: true, asTask: false, password: '' })
  })

  it('builds the destination path from targetDir and relPath', () => {
    const { q, calls } = setup((d) => (d === '/本地存储' ? 'pw' : ''))
    q.enqueue([{ file: fileOf('b.txt'), relPath: 'A/b.txt' }], '/本地存储', { overwrite: true, asTask: true })
    expect(calls[0]!.dst).toBe('/本地存储/A/b.txt')
    expect(calls[0]!.o).toEqual({ overwrite: true, asTask: true, password: 'pw' })
    expect(q.uploads()[0]).toMatchObject({ name: 'b.txt', relPath: 'A/b.txt', dir: '/本地存储', size: 1, status: 'uploading' })
  })

  it('invalidates the target directory when an upload finishes', async () => {
    const { q, onFinished, done } = setup()
    q.enqueue([{ file: fileOf('b.txt'), relPath: 'b.txt' }], '/本地存储', opts)
    expect(onFinished).not.toHaveBeenCalled()
    done(0)
    await flush()
    expect(onFinished.mock.calls).toEqual([['/本地存储']])
  })

  it('also refreshes each folder created on the way to the file', async () => {
    const { q, onFinished, done } = setup()
    q.enqueue([{ file: fileOf('d.txt'), relPath: 'A/C/d.txt' }], '/x', opts)
    done(0)
    await flush()
    expect(onFinished.mock.calls).toEqual([['/x'], ['/x/A'], ['/x/A/C']])
  })

  it('never moves progress backwards and clears the speed in the backend phase', () => {
    const { q, calls } = setup()
    q.enqueue([{ file: fileOf('a'), relPath: 'a' }], '/d', opts)
    const h = calls[0]!.h
    h.onProgress(60, 500)
    h.onProgress(30, 400)
    expect(q.uploads()[0]).toMatchObject({ progress: 60, speed: 400 })
    h.onStatus('backending')
    expect(q.uploads()[0]).toMatchObject({ status: 'backending', speed: 0 })
  })

  it('清除已完成 clears completed uploads only: failed and canceled ones keep their retry', async () => {
    const { q, done, fail, uploadFn } = setup()
    q.enqueue(['a', 'b', 'c', 'd'].map((n) => ({ file: fileOf(n), relPath: n })), '/d', opts)
    done(0)
    fail(1, 'boom')
    await flush()
    q.cancel(q.uploads()[3]!.id)
    expect(statuses(q)).toEqual(['done', 'error', 'uploading', 'canceled'])
    q.clearFinished()
    expect(q.uploads().map((u) => `${u.name}:${u.status}`)).toEqual(['b:error', 'c:uploading', 'd:canceled'])
    q.retry(q.uploads()[0]!.id)
    expect(uploadFn).toHaveBeenCalledTimes(5) // a, b, c, d, then b again
    expect(statuses(q)).toEqual(['uploading', 'uploading', 'canceled'])
  })

  it('removes one failed or canceled row with its file; running rows stay', async () => {
    const { q, fail } = setup()
    q.enqueue(['a', 'b'].map((n) => ({ file: fileOf(n), relPath: n })), '/d', opts)
    fail(0, 'boom')
    await flush()
    const [a, b] = q.uploads()
    q.remove(b!.id) // still uploading
    q.remove(a!.id)
    expect(q.uploads().map((u) => u.name)).toEqual(['b'])
    q.retry(a!.id) // gone with its file
    expect(q.uploads().map((u) => u.name)).toEqual(['b'])
  })
})

describe('batchDirs', () => {
  afterEach(() => vi.useRealTimers())

  it('re-lists the first finished folder at once, then the rest together once uploads go quiet for 1.5 s', async () => {
    vi.useFakeTimers()
    const run = vi.fn()
    const add = batchDirs(run)
    add('/a')
    add('/z') // finished in the same moment: goes along
    await vi.advanceTimersByTimeAsync(0)
    expect(run.mock.calls).toEqual([[['/a', '/z']]])
    add('/a')
    add('/b')
    await vi.advanceTimersByTimeAsync(1000)
    add('/a') // another one finished: the quiet starts again
    await vi.advanceTimersByTimeAsync(1400)
    expect(run).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(100)
    expect(run.mock.calls[1]).toEqual([['/a', '/b']])
    // Quiet since: the next upload to finish shows at once again.
    await vi.advanceTimersByTimeAsync(5000)
    add('/c')
    await vi.advanceTimersByTimeAsync(0)
    expect(run.mock.calls[2]).toEqual([['/c']])
  })

  it('a long folder upload that never goes quiet re-lists at most every 10 s (spares cloud drives’ rate limits)', async () => {
    vi.useFakeTimers()
    const run = vi.fn()
    const add = batchDirs(run)
    add('/d')
    await vi.advanceTimersByTimeAsync(0)
    expect(run).toHaveBeenCalledTimes(1)
    for (let ms = 0; ms < 25_000; ms += 400) {
      add(ms % 800 ? '/d' : '/d/sub')
      await vi.advanceTimersByTimeAsync(400)
    }
    // 25 s of a file finishing every 0.4 s: the first at once, then one 10 s after each batch began.
    expect(run).toHaveBeenCalledTimes(3)
    expect(run.mock.calls[1]).toEqual([['/d/sub', '/d']])
    await vi.advanceTimersByTimeAsync(1500)
    expect(run).toHaveBeenCalledTimes(4) // the tail once it is quiet
  })
})

describe('upload queue across accounts (F28)', () => {
  function owned() {
    const c = controllable()
    const who = { now: 'A' }
    const q = createUploadQueue({ uploadFn: c.uploadFn, onFinished: vi.fn(), passwordFor: () => '', account: () => who.now, max: 1 })
    return { ...c, q, who }
  }

  it('never starts or retries an item under another account than the one it was queued by', async () => {
    const { q, uploadFn, fail, done, who } = owned()
    q.enqueue(['a', 'b'].map((n) => ({ file: fileOf(n), relPath: n })), '/d', opts)
    fail(0, 'boom')
    who.now = '' // signed out (the token was refused)
    await flush()
    expect(uploadFn).toHaveBeenCalledTimes(1) // b did not start for nobody
    expect(statuses(q)).toEqual(['error', 'error'])
    expect(q.uploads()[1]!.error).toBe('已退出登录')
    who.now = 'B'
    q.retry(q.uploads()[0]!.id)
    expect(uploadFn).toHaveBeenCalledTimes(1) // not as B either
    who.now = 'A' // the same account signed in again
    q.retry(q.uploads()[0]!.id)
    expect(uploadFn).toHaveBeenCalledTimes(2)
    done(1)
    await flush()
    expect(statuses(q)).toEqual(['done', 'error'])
  })

  it('reset stops running uploads and forgets every item and its file', async () => {
    const { q, calls, who } = owned()
    q.enqueue(['a', 'b'].map((n) => ({ file: fileOf(n), relPath: n })), '/d', opts)
    q.reset()
    expect(calls[0]!.h.signal.aborted).toBe(true)
    expect(q.uploads()).toEqual([])
    expect(q.activeCount()).toBe(0)
    await flush()
    q.retry('up1') // nothing left to run
    who.now = 'A'
    expect(calls).toHaveLength(1)
  })
})

describe('reactive localized upload errors', () => {
  afterEach(async () => {
    await setLocale('zh-CN')
  })

  it('re-localizes client-generated errors when locale switches while preserving raw server errors', async () => {
    await setLocale('zh-CN')
    const c = controllable()
    const who = { now: 'A' }
    const q = createUploadQueue({ uploadFn: c.uploadFn, onFinished: vi.fn(), passwordFor: () => '', account: () => who.now, max: 5 })
    q.enqueue(['net', 'http', 'fail', 'stall', 'srv', 'out'].map((n) => ({ file: fileOf(n), relPath: n })), '/d', opts)

    c.calls[0]!.reject(new NetworkError('network error'))
    c.calls[1]!.reject(new UploadError('common.http_error', { status: 502 }))
    c.calls[2]!.reject(new UploadError('upload.failed'))
    c.calls[3]!.reject(new UploadError('upload.stalled'))
    c.calls[4]!.reject(new Error('raw server error'))
    who.now = '' // causes queued 6th item ('out') to fail as signed out
    await flush()

    expect(q.uploads().map(uploadErrorText)).toEqual([
      '网络错误',
      '请求失败（HTTP 502）',
      '上传失败',
      '存储写入太慢，上传已停止',
      'raw server error',
      '已退出登录',
    ])

    await setLocale('en')
    expect(q.uploads().map(uploadErrorText)).toEqual([
      'Network error',
      'Request failed (HTTP 502)',
      'Upload failed',
      'The storage can’t keep up; the upload stopped',
      'raw server error',
      'Signed out',
    ])
  })
})

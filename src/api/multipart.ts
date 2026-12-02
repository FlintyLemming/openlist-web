// The resumable multipart protocol (/api/fs/multipart/*), ported from the old frontend
// (OpenList-Frontend src/pages/home/uploads/multipart.ts): same requests, same retry and resume rules.
import { settingBool, settingNum } from '~/state/session'
import type { Resp } from './http'
import { apiUrl, authHeader, createMeter, NetworkError, streamUpload, UploadError, xhrSend, type UploadHooks, type UploadOpts } from './upload'

type MultipartState = 'receiving' | 'completed' | 'failed_retriable' | 'failed_permanent' | 'aborted'

interface Snapshot {
  upload_id: string
  state: MultipartState
  attempt: number
  path: string
  size: number
  chunk_size: number
  total_chunks: number
  received: [number, number][]
  received_bytes: number
  frontier: number
  storage_progress: number
  error?: string
}

/** The transport, injectable for tests. Each call answers a server envelope, or `undefined` for a transport failure. */
export interface MpIo {
  post(path: string, headers: Record<string, string>): Promise<Resp<any> | undefined>
  put(path: string, headers: Record<string, string>, body: Blob, onProgress: (loaded: number) => void): Promise<Resp<any> | undefined>
  get(path: string): Promise<Resp<any> | undefined>
  sleep(ms: number): Promise<void>
}

const MB = 1024 * 1024
// concurrent chunk requests; the server-side window holds 8 chunks, so 3 in-flight ascending uploads virtually never
// hit flow control
const INFLIGHT = 3
// flow control (429 / server window full) is not failure: the server already parks each chunk request for up to ~10s
// waiting for a slot, so retries here only happen when the storage uplink is genuinely slower than the client — be
// patient rather than declaring a large upload dead
const MAX_FLOW_RETRIES = 400
const ABORT = '/fs/multipart/abort'
const NEVER = new AbortController().signal

/** XHR to the API with the token. Cancellation (the signal) throws; every other failure is `undefined`. */
export function createMpIo(signal: AbortSignal): MpIo {
  const send = async (method: 'GET' | 'PUT' | 'POST', path: string, headers: Record<string, string>, body?: Blob, onProgress?: (n: number) => void) => {
    // Discarding a canceled session has to outlive the upload it ends.
    const sig = path === ABORT ? NEVER : signal
    let r: { status: number; body: unknown }
    try {
      r = await xhrSend({ method, url: apiUrl(path), headers: { ...authHeader(), ...headers }, body, signal: sig, onUploadProgress: onProgress })
    } catch (e) {
      if (sig.aborted) throw e
      return undefined
    }
    const b = r.body as Partial<Resp<unknown>> | null
    // A genuine server envelope is always HTTP 200 and always carries a `data` key, so anything else (a proxy's error
    // page, a CDN-level rejection) is a transport-layer failure — never to be mistaken for a server verdict.
    return r.status === 200 && typeof b === 'object' && b !== null && typeof b.code === 'number' && 'data' in b ? (b as Resp<any>) : undefined
  }
  return {
    post: (path, headers) => send('POST', path, headers),
    put: (path, headers, body, onProgress) => send('PUT', path, headers, body, onProgress),
    get: (path) => send('GET', path, {}),
    sleep: (ms) =>
      new Promise<void>((resolve, reject) => {
        if (signal.aborted) return reject(signal.reason)
        const stop = () => {
          clearTimeout(timer)
          reject(signal.reason)
        }
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', stop)
          resolve()
        }, ms)
        signal.addEventListener('abort', stop, { once: true })
      }),
  }
}

const statusOf = (io: MpIo, id: string) => io.get(`/fs/multipart/status?upload_id=${encodeURIComponent(id)}`) as Promise<Resp<Snapshot> | undefined>

/**
 * Uploads `file` in chunks through a server session that survives interruptions. Files no bigger than one chunk, and
 * storages without session support (`init` answers `data: null`), go through `fallback` (the stream upload) instead.
 */
export async function multipartUpload(
  file: File,
  dstPath: string,
  o: UploadOpts & { chunkMB: number },
  h: UploadHooks,
  io: MpIo = createMpIo(h.signal),
  fallback: typeof streamUpload = streamUpload,
): Promise<void> {
  const stream = () => fallback(file, dstPath, { overwrite: o.overwrite, asTask: o.asTask, password: o.password }, h)
  // a single-chunk multipart upload costs 3 requests where stream costs 1, and small files pass CDN body limits anyway
  const threshold = Math.max(1, o.chunkMB) * MB
  if (file.size <= threshold) return stream()

  h.onStatus('uploading')
  // sessions are synchronous pipelines: As-Task does not apply to them
  const headers: Record<string, string> = {
    'File-Path': encodeURIComponent(dstPath),
    'X-File-Size': String(file.size),
    // suggest slicing by the same size the fallback decision was made with; the server clamps to [1MB, admin ceiling]
    // and echoes chunk_size back
    'X-Chunk-Size': String(threshold),
    'Content-Type': file.type || 'application/octet-stream',
    'Last-Modified': String(file.lastModified),
    Password: o.password,
    Overwrite: String(o.overwrite),
  }
  // init resumes an interrupted session of the same path+size transparently: `received` tells us which chunks to skip;
  // a failed_retriable session reports nothing received and re-sending from chunk 0 re-fills it. init is idempotent
  // thanks to the resume semantics, so a transient network failure is safe to retry.
  let init: Resp<Snapshot | null> | undefined
  for (let i = 0; ; i++) {
    init = await io.post('/fs/multipart/init', headers)
    if (init) break
    if (i >= 2) throw new NetworkError('multipart init failed: network error')
    await io.sleep(1000 * (i + 1))
  }
  if (init.code !== 200) throw new Error(init.message)
  const session = init.data
  // the storage cannot take sessions: stream instead, so every storage can be uploaded to
  if (!session) return stream()
  if (session.state === 'completed') return h.onProgress(100, 0) // rapid upload finished before a single chunk was sent

  try {
    await sendChunks(io, file, session, h)
    // every chunk is on the server; the driver is still writing to the storage
    h.onStatus('backending')
    await complete(io, session.upload_id)
    h.onProgress(100, 0)
  } catch (e) {
    // a canceled upload must not leave the server holding its window for the session's 30-minute lifetime
    if (h.signal.aborted) io.post(ABORT, { 'X-Upload-Id': session.upload_id }).catch(() => {})
    throw e
  }
}

async function sendChunks(io: MpIo, file: File, session: Snapshot, h: UploadHooks): Promise<void> {
  const uploadId = session.upload_id
  const chunkSize = session.chunk_size
  const total = session.total_chunks
  const chunkLen = (idx: number) => (idx === total - 1 ? file.size - idx * chunkSize : chunkSize)

  const have = new Set<number>()
  for (const [lo, hi] of session.received ?? []) for (let i = lo; i <= hi; i++) have.add(i)
  const missing: number[] = []
  for (let i = 0; i < total; i++) if (!have.has(i)) missing.push(i)

  let ackedBytes = session.received_bytes ?? 0
  const inflight = new Map<number, number>()
  // a rejected chunk drops its in-flight bytes from the sum until it is resent; the meter reports the high-water mark
  // so progress plateaus instead of jumping backwards
  const meter = createMeter(file.size, ackedBytes)
  const report = () => {
    let sum = 0
    for (const v of inflight.values()) sum += v
    h.onProgress(...meter(ackedBytes + sum))
  }

  let completedEarly = false // rapid upload finished the session server-side
  let fatal: Error | undefined

  const sendChunk = async (idx: number) => {
    const blob = file.slice(idx * chunkSize, idx * chunkSize + chunkLen(idx))
    const headers = { 'X-Upload-Id': uploadId, 'X-Chunk-Index': String(idx), 'Content-Type': 'application/octet-stream' }
    let flowRetries = 0
    for (;;) {
      if (completedEarly || fatal) return
      // a transport failure (network hiccup, CDN-level rejection) yields undefined — the probe below decides between
      // resending and giving up
      const resp = (await io.put('/fs/multipart/chunk', headers, blob, (loaded) => {
        inflight.set(idx, loaded)
        report()
      })) as Resp<Snapshot> | undefined
      inflight.delete(idx)
      if (resp && resp.code === 200) {
        ackedBytes += chunkLen(idx)
        if (resp.data?.state === 'completed') completedEarly = true
        report()
        return
      }
      report() // nothing landed: a stall must show in the speed, not freeze it
      if (resp && resp.code !== 429 && resp.code !== 409) throw new Error(resp.message)
      if (!resp) {
        // a rapid upload may have completed the session while this chunk was mid-flight; the early server response
        // surfaces as a network error — ask the session before assuming the network actually failed
        const st = await statusOf(io, uploadId)
        if ((st?.code === 200 && st.data.state === 'completed') || st?.code === 404 /* completed sessions are reaped after success */) {
          completedEarly = true
          return
        }
        if (st?.code === 200 && st.data.state.startsWith('failed')) throw st.data.error ? new Error(st.data.error) : new UploadError('upload.failed')
      }
      flowRetries++
      if (flowRetries > MAX_FLOW_RETRIES) throw new UploadError('upload.stalled')
      await io.sleep(resp ? 800 : Math.min(1200 * flowRetries, 4800))
    }
  }

  // refill protocol: a failed_retriable session restarts only when chunk 0 arrives, so send it alone first —
  // concurrent siblings would race the respawn and be rejected
  let startFrom = 0
  if (session.state === 'failed_retriable' && missing.length > 0) {
    await sendChunk(missing[0]!)
    startFrom = 1
  }

  // ascending order keeps the server window flowing without back-pressure
  let nextIdx = startFrom
  const worker = async () => {
    for (;;) {
      if (completedEarly || fatal) return
      const i = nextIdx++
      if (i >= missing.length) return
      try {
        await sendChunk(missing[i]!)
      } catch (e) {
        fatal = e instanceof Error ? e : new Error(String(e))
        return
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(INFLIGHT, missing.length) || 1 }, worker))
  if (fatal) throw fatal
}

async function complete(io: MpIo, uploadId: string): Promise<void> {
  let settled = false
  // a CDN-cut connection resolves to undefined and the polling below takes over; the catch is defensive — the io
  // throws only on cancellation
  const completePromise = (io.post('/fs/multipart/complete', { 'X-Upload-Id': uploadId }) as Promise<Resp<Snapshot> | undefined>)
    .catch(() => undefined)
    .finally(() => {
      settled = true
    })
  // while the driver writes, poll every 2 s: each status call also keeps the session from expiring when the storage is
  // slow (the bar stays full meanwhile — progress never goes back). Stop waiting the moment complete answers.
  while (!settled) {
    await Promise.race([io.sleep(2000), completePromise])
    if (settled) break
    await statusOf(io, uploadId)
  }
  const fin = await completePromise
  if (fin) {
    if (fin.code !== 200) throw new Error(fin.message)
    return
  }
  // the complete request never came back — poll the session to its end
  for (;;) {
    await io.sleep(2000)
    const st = await statusOf(io, uploadId)
    if (!st) continue // transient blip while the driver finishes — keep polling
    // completed sessions are removed right after they are reaped; with all chunks acknowledged this means the upload
    // finished
    if (st.code === 404) return
    if (st.code !== 200) throw new Error(st.message)
    switch (st.data.state) {
      case 'completed':
        return
      case 'receiving':
        continue
      default:
        throw st.data.error ? new Error(st.data.error) : new UploadError('upload.failed')
    }
  }
}

/** Uploads one file the way the site allows: the multipart protocol when it is enabled, else one stream request. */
export function uploadFile(file: File, dstPath: string, o: UploadOpts, h: UploadHooks): Promise<void> {
  if (!settingBool('multipart_enabled')) return streamUpload(file, dstPath, o, h)
  return multipartUpload(file, dstPath, { ...o, chunkMB: settingNum('multipart_chunk_size', 10) }, h)
}

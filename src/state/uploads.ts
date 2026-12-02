import { createSignal, type Accessor } from 'solid-js'
import { createStore } from 'solid-js/store'
import { uploadFile } from '~/api/multipart'
import { NetworkError, UploadError, type UploadHooks, type UploadI18nError, type UploadOpts } from '~/api/upload'
import { t } from '~/i18n'
import { basename, joinPath, normalizePath } from '~/lib/path'
import { refreshDirs } from '~/pages/files/ops'
import { storedPasswordFor } from './files'
import { account, onAccountReset } from './session'

export type UploadStatus = 'pending' | 'uploading' | 'backending' | 'done' | 'error' | 'canceled'

export interface UploadItem {
  id: string
  name: string
  /** Path below `dir`, with the folders of a folder upload (`A/b.txt`). */
  relPath: string
  /** The folder the upload was started in. */
  dir: string
  size: number
  status: UploadStatus
  /** 0–100, never backwards within one attempt. */
  progress: number
  /** Bytes per second while uploading, else 0. */
  speed: number
  error?: string
  /** Structured i18n error for client-generated failures so UI updates reactively when locale changes. */
  errorI18n?: UploadI18nError
}

export const MAX_CONCURRENT = 2

type UploadFn = (file: File, dstPath: string, o: UploadOpts, h: UploadHooks) => Promise<void>

export const isActive = (s: UploadStatus): boolean => s === 'pending' || s === 'uploading' || s === 'backending'
const isRunning = (s: UploadStatus) => s === 'uploading' || s === 'backending'

/** The folder the upload started in and every folder on the way to the file: their listings change when it lands. */
function foldersTouched(dir: string, relPath: string): string[] {
  const out = [dir]
  for (const seg of relPath.split('/').slice(0, -1)) out.push(joinPath(out[out.length - 1]!, seg))
  return out
}

/** Resolves an upload item's error text reactively for the current locale. */
export function uploadErrorText(item: Pick<UploadItem, 'error' | 'errorI18n'>): string {
  return item.errorI18n ? t(item.errorI18n.key, item.errorI18n.params) : (item.error ?? '')
}

function errorPatch(e: unknown): Pick<UploadItem, 'error' | 'errorI18n'> {
  if (e instanceof NetworkError) return { error: t('upload.network_error'), errorI18n: { key: 'upload.network_error', params: undefined } }
  if (e instanceof UploadError) return { error: t(e.key, e.params), errorI18n: { key: e.key, params: e.params } }
  if (e instanceof Error && e.message) return { error: e.message, errorI18n: undefined }
  return { error: t('ops.failed'), errorI18n: { key: 'ops.failed', params: undefined } }
}

/**
 * The upload queue (spec §8.9): files wait in order and at most `max` upload at once. `onFinished(dir)` is called for each
 * folder whose listing an upload changed. An item only ever runs for the account that queued it (`account`, '' when
 * nobody is signed in): it fails as "signed out" rather than start for nobody or for someone else.
 */
export function createUploadQueue(deps: {
  uploadFn: UploadFn
  onFinished: (dir: string) => void
  passwordFor: (dir: string) => string
  account?: () => string
  max?: number
}) {
  const max = deps.max ?? MAX_CONCURRENT
  const accountNow = deps.account ?? (() => '')
  const [state, setState] = createStore<{ items: UploadItem[] }>({ items: [] })
  const [active, setActive] = createSignal(0)
  /** What an item needs to run again; `ctrl` belongs to its current attempt, `owner` is the account that queued it. */
  const jobs = new Map<string, { file: File; o: { overwrite: boolean; asTask: boolean }; owner: string; ctrl?: AbortController }>()
  const pos = new Map<string, number>()
  let seq = 0
  let running = 0
  let nextPending = 0

  const rebuildPos = () => {
    pos.clear()
    for (let i = 0; i < state.items.length; i++) pos.set(state.items[i]!.id, i)
  }
  const find = (id: string) => {
    const i = pos.get(id)
    return i === undefined ? undefined : state.items[i]
  }
  const patch = (id: string, p: Partial<UploadItem>) => {
    const i = pos.get(id)
    if (i === undefined) return
    const prev = state.items[i]!.status
    if (p.status !== undefined && p.status !== prev) {
      running += (isRunning(p.status) ? 1 : 0) - (isRunning(prev) ? 1 : 0)
      const da = (isActive(p.status) ? 1 : 0) - (isActive(prev) ? 1 : 0)
      if (da !== 0) setActive((n) => n + da)
    }
    setState('items', i, p)
  }

  const uploads: Accessor<UploadItem[]> = () => state.items
  const activeCount: Accessor<number> = active

  function pump(): void {
    while (running < max && nextPending < state.items.length) {
      const it = state.items[nextPending]!
      nextPending++
      if (it.status !== 'pending') continue
      if (jobs.get(it.id)?.owner !== accountNow()) {
        patch(it.id, { status: 'error', speed: 0, error: t('upload.signed_out'), errorI18n: { key: 'upload.signed_out', params: undefined } })
        continue
      }
      void run(it.id)
    }
  }

  async function run(id: string): Promise<void> {
    const job = jobs.get(id)
    const it = find(id)
    if (!job || !it) return
    const ctrl = new AbortController()
    job.ctrl = ctrl
    const live = () => !ctrl.signal.aborted // a canceled attempt must not touch the item again
    patch(id, { status: 'uploading', progress: 0, speed: 0, error: undefined, errorI18n: undefined })
    try {
      await deps.uploadFn(job.file, joinPath(it.dir, it.relPath), { ...job.o, password: deps.passwordFor(it.dir) }, {
        signal: ctrl.signal,
        onProgress: (p, speed) => {
          if (live()) patch(id, { progress: Math.max(find(id)?.progress ?? 0, Math.min(100, p)), speed })
        },
        onStatus: (s) => {
          if (live()) patch(id, s === 'backending' ? { status: s, speed: 0 } : { status: s })
        },
      })
      if (!live()) return
      patch(id, { status: 'done', progress: 100, speed: 0 })
      jobs.delete(id) // finished uploads cannot be retried: drop the File reference
      for (const d of foldersTouched(it.dir, it.relPath)) deps.onFinished(d)
    } catch (e) {
      if (live()) patch(id, { status: 'error', speed: 0, ...errorPatch(e) })
    } finally {
      if (job.ctrl === ctrl) job.ctrl = undefined
      pump()
    }
  }

  function enqueue(files: { file: File; relPath: string }[], targetDir: string, o: { overwrite: boolean; asTask: boolean }): void {
    const dir = normalizePath(targetDir)
    const base = state.items.length
    const added = files.map(({ file, relPath }, k): UploadItem => {
      const id = `up${++seq}`
      const rel = normalizePath(relPath).slice(1)
      jobs.set(id, { file, o: { overwrite: o.overwrite, asTask: o.asTask }, owner: accountNow() })
      pos.set(id, base + k)
      return { id, name: basename(rel), relPath: rel, dir, size: file.size, status: 'pending', progress: 0, speed: 0 }
    })
    setActive((n) => n + added.length)
    setState('items', (l) => [...l, ...added])
    pump()
  }

  /** Stops a queued or running upload; its slot goes to the next one in line. */
  function cancel(id: string): void {
    const it = find(id)
    if (!it || !isActive(it.status)) return
    patch(id, { status: 'canceled', speed: 0 })
    jobs.get(id)?.ctrl?.abort()
    pump()
  }

  /** Queues a failed or canceled upload again, from the start; `o` replaces its options (the user may have changed them). */
  function retry(id: string, o?: { overwrite: boolean; asTask: boolean }): void {
    const it = find(id)
    const job = jobs.get(id)
    if (!it || !job || (it.status !== 'error' && it.status !== 'canceled') || job.owner !== accountNow()) return
    if (o) job.o = { overwrite: o.overwrite, asTask: o.asTask }
    patch(id, { status: 'pending', progress: 0, speed: 0, error: undefined, errorI18n: undefined })
    const idx = pos.get(id)
    if (idx !== undefined && idx < nextPending) nextPending = idx
    pump()
  }

  /** 清除已完成 (spec §8.9): drops the completed uploads. Failed and canceled ones stay, with their retry. */
  function clearFinished(): void {
    for (const i of state.items) if (i.status === 'done') jobs.delete(i.id)
    setState('items', (l) => l.filter((i) => i.status !== 'done'))
    rebuildPos()
    nextPending = 0
  }

  /** Drops one upload that is over (failed, canceled or done) with its file; a running one must be canceled first. */
  function remove(id: string): void {
    const it = find(id)
    if (!it || isActive(it.status)) return
    jobs.delete(id)
    setState('items', (l) => l.filter((i) => i.id !== id))
    rebuildPos()
    nextPending = 0
  }

  /** Stops every upload and forgets all items with their files (the account that queued them signed out). */
  function reset(): void {
    const activeJobs = [...jobs.values()]
    jobs.clear()
    pos.clear()
    running = 0
    nextPending = 0
    setActive(0)
    setState('items', [])
    for (const j of activeJobs) j.ctrl?.abort()
  }

  return { uploads, activeCount, enqueue, cancel, retry, clearFinished, remove, reset }
}

/**
 * Collects folders and hands them to `run` together. After a quiet spell the first folder goes at once (one upload shows
 * up in the list straight away); while uploads keep finishing, the rest wait until none has finished for `quiet` ms, but
 * never longer than `ceiling` ms. A long folder upload so re-lists (refresh: true) every 10 s at most, which spares the
 * rate limits of cloud drives, rather than about once a second.
 */
export function batchDirs(run: (dirs: string[]) => unknown, quiet = 1500, ceiling = 10_000): (dir: string) => void {
  const pending = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let leading = false // the timer is the at-once run: folders that come before it fires go along
  let first = 0 // when the oldest waiting folder came in
  let last = -Infinity // when `run` last ran
  const flush = () => {
    timer = undefined
    leading = false
    last = Date.now()
    const dirs = [...pending]
    pending.clear()
    void run(dirs)
  }
  return (dir) => {
    const now = Date.now()
    if (!pending.size) first = now
    pending.add(dir)
    if (leading) return
    if (timer === undefined && now - last >= quiet) {
      leading = true
      timer = setTimeout(flush, 0)
      return
    }
    clearTimeout(timer)
    timer = setTimeout(flush, Math.min(quiet, first + ceiling - now))
  }
}

/** The app's queue: finished uploads re-list their folders in place (scroll and selection stay) and in the folder tree. */
export const uploadQueue = createUploadQueue({
  uploadFn: uploadFile,
  onFinished: batchDirs((dirs) => refreshDirs(dirs)),
  passwordFor: storedPasswordFor,
  account,
})

onAccountReset(uploadQueue.reset)

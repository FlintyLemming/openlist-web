import { basename } from '~/lib/path'
import { zipStream, type ZipInput } from '~/lib/zip'
import { saveLink } from '../fileOps'
import type { PackFile, PackPlan } from './collect'

/** Desktop Chrome / Edge over HTTPS or localhost can stream a ZIP straight to disk (spec §8.10, §17.7). */
export function canStreamToDisk(w: Window = window): boolean {
  return typeof w.showSaveFilePicker === 'function' && Boolean(w.isSecureContext)
}

/** Must be invoked directly from a user gesture; returns `null` when the user cancels the save dialog. */
export async function pickZipTarget(name: string): Promise<FileSystemWritableFileStream | null> {
  if (!window.showSaveFilePicker) return null
  try {
    const handle = await window.showSaveFilePicker({
      suggestedName: name,
      types: [{ description: 'ZIP', accept: { 'application/zip': ['.zip'] } }],
    })
    return await handle.createWritable()
  } catch (e) {
    if ((e instanceof DOMException || e instanceof Error) && e.name === 'AbortError') return null
    throw e
  }
}

function parseModified(iso: string): Date | undefined {
  if (!iso) return undefined
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) || d.getFullYear() <= 1 ? undefined : d
}

/** Pipes the collected plan into `target`; any source error or abort tears down the writable so no half-file remains. */
export async function writeZip(
  plan: PackPlan,
  target: WritableStream<Uint8Array>,
  deps: {
    open(f: PackFile, signal: AbortSignal): Promise<ReadableStream<Uint8Array>>
    signal: AbortSignal
    onProgress(p: { index: number; name: string; bytes: number }): void
  },
): Promise<void> {
  if (deps.signal.aborted) {
    await target.abort(deps.signal.reason).catch(() => {})
    throw deps.signal.reason ?? new DOMException('aborted', 'AbortError')
  }
  const fileCount = plan.files.length
  let curIndex = 0
  let curName = ''
  let bytes = 0
  const inputs: ZipInput[] = [
    ...plan.files.map((f) => ({
      name: f.zipName,
      size: f.size,
      modified: parseModified(f.modified),
      open: () => deps.open(f, deps.signal),
    })),
    ...plan.emptyDirs.map((name) => ({ name, size: 0, dir: true })),
  ]
  const stream = zipStream(inputs, {
    onFile(name, index) {
      if (index < fileCount) {
        curIndex = index
        curName = name
        deps.onProgress({ index, name, bytes })
      }
    },
    onBytes(n) {
      bytes += n
      deps.onProgress({ index: curIndex, name: curName, bytes })
    },
  })
  await stream.pipeTo(target, { signal: deps.signal })
}

/** Fallback when disk streaming is unavailable: triggers one browser download every `gapMs` milliseconds. */
export async function oneByOne(
  files: readonly PackFile[],
  link: (f: PackFile) => string,
  gapMs = 400,
  signal?: AbortSignal,
): Promise<void> {
  for (let i = 0; i < files.length; i++) {
    if (signal?.aborted) return
    const f = files[i]!
    saveLink(link(f), basename(f.zipName))
    if (i < files.length - 1 && gapMs > 0) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          signal?.removeEventListener('abort', stop)
          resolve()
        }, gapMs)
        const stop = () => {
          clearTimeout(timer)
          resolve()
        }
        signal?.addEventListener('abort', stop, { once: true })
      })
    }
  }
}

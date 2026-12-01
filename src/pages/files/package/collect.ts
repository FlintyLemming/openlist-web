import type { Resp } from '~/api/http'
import type { FsListData, Obj } from '~/api/types'
import { basename, joinPath } from '~/lib/path'

export interface PackFile {
  zipName: string
  /** Path in the current space (user path, or share-internal path). */
  path: string
  size: number
  modified: string
  sign: string
}

export interface PackPlan {
  files: PackFile[]
  emptyDirs: string[]
  bytes: number
}

export class CollectError extends Error {
  readonly path: string
  constructor(path: string, message: string) {
    super(message)
    this.path = path
  }
}

function abortErr(signal: AbortSignal): DOMException {
  return signal.reason instanceof DOMException && signal.reason.name === 'AbortError'
    ? signal.reason
    : new DOMException('aborted', 'AbortError')
}

function checkAbort(signal: AbortSignal): void {
  if (signal.aborted) throw abortErr(signal)
}

/** Walks `objs` under `dir` depth-first in listing order; stops at the first unreadable folder or abort. */
export async function collect(
  dir: string,
  objs: readonly Obj[],
  deps: {
    list(path: string, signal: AbortSignal): Promise<Resp<FsListData>>
    signal: AbortSignal
    onCount?(files: number): void
  },
): Promise<PackPlan> {
  const files: PackFile[] = []
  const emptyDirs: string[] = []
  let bytes = 0

  async function walk(parentPath: string, prefix: string, items: readonly Obj[]): Promise<void> {
    for (const o of items) {
      checkAbort(deps.signal)
      const itemPath = joinPath(parentPath, o.name)
      const rel = prefix ? `${prefix}/${o.name}` : o.name
      if (!o.is_dir) {
        const size = Math.max(0, o.size || 0)
        files.push({ zipName: rel, path: itemPath, size, modified: o.modified, sign: o.sign })
        bytes += size
        deps.onCount?.(files.length)
      } else {
        const r = await deps.list(itemPath, deps.signal)
        checkAbort(deps.signal)
        if (r.code === -1) throw abortErr(deps.signal)
        if (r.code !== 200) throw new CollectError(itemPath, r.message)
        const children = r.data?.content ?? []
        if (children.length === 0) emptyDirs.push(`${rel}/`)
        else await walk(itemPath, rel, children)
      }
    }
  }

  await walk(dir, '', objs)
  return { files, emptyDirs, bytes }
}

/** Default archive filename: single item's name, otherwise current folder's name, otherwise `fallback`. */
export function zipNameFor(dir: string, objs: readonly Obj[], fallback: string): string {
  const base = objs.length === 1 ? objs[0]!.name : basename(dir) || fallback || 'OpenList'
  return `${base}.zip`
}

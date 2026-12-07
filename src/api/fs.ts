import { request, type Resp } from './http'
import type { FsGetData, FsListData, Obj, VideoPreviewData } from './types'

const post = <T>(path: string, body: unknown, signal?: AbortSignal, o?: { anonymous?: boolean }) =>
  request<T>('POST', path, { body, ...(signal ? { signal } : {}), ...(o?.anonymous ? { anonymous: true } : {}) })

export async function fsList(
  p: { path: string; password?: string; page?: number; perPage?: number; refresh?: boolean },
  signal?: AbortSignal,
  o?: { anonymous?: boolean },
): Promise<Resp<FsListData>> {
  const body = { path: p.path, password: p.password ?? '', page: p.page ?? 1, per_page: p.perPage ?? 0, refresh: p.refresh ?? false }
  const r = await post<FsListData>('/fs/list', body, signal, o)
  if (p.refresh && r.code === 403 && /refresh without permission/i.test(r.message)) {
    return post<FsListData>('/fs/list', { ...body, refresh: false }, signal, o)
  }
  return r
}

export const fsGet = (path: string, password = '', signal?: AbortSignal, o?: { anonymous?: boolean }): Promise<Resp<FsGetData>> =>
  post('/fs/get', { path, password }, signal, o)

export const fsVideoPreview = (path: string, password = '', signal?: AbortSignal): Promise<Resp<VideoPreviewData>> =>
  post('/fs/other', { path, password, method: 'video_preview' }, signal)

export const fsDirs = (path: string, password = '', signal?: AbortSignal): Promise<Resp<{ name: string; modified: string }[] | null>> =>
  post('/fs/dirs', { path, password }, signal)

export const fsMkdir = (path: string): Promise<Resp<null>> => post('/fs/mkdir', { path })

/**
 * Refused (403 "file [x] exists") when the new name is taken (the server checks, not the client). /fs/batch_rename has no such check:
 * it silently replaces the file that had the name, so the app never uses it.
 */
export const fsRename = (path: string, name: string): Promise<Resp<null>> => post('/fs/rename', { path, name, overwrite: false })

export const fsCopy = (o: { srcDir: string; dstDir: string; names: string[]; conflict: 'skip' | 'overwrite' | 'merge' }): Promise<Resp<unknown>> =>
  post('/fs/copy', {
    src_dir: o.srcDir,
    dst_dir: o.dstDir,
    names: o.names,
    overwrite: o.conflict === 'overwrite',
    skip_existing: o.conflict === 'skip',
    merge: o.conflict === 'merge',
  })

export const fsMove = (o: { srcDir: string; dstDir: string; names: string[]; conflict: 'skip' | 'overwrite' }): Promise<Resp<unknown>> =>
  post('/fs/move', {
    src_dir: o.srcDir,
    dst_dir: o.dstDir,
    names: o.names,
    overwrite: o.conflict === 'overwrite',
    skip_existing: o.conflict === 'skip',
    merge: false,
  })

export const fsRemove = (dir: string, names: string[]): Promise<Resp<null>> => post('/fs/remove', { dir, names })

export const fsRemoveEmptyDirs = (srcDir: string): Promise<Resp<null>> => post('/fs/remove_empty_directory', { src_dir: srcDir })

export const fsSearch = (
  o: { parent: string; keywords: string; page: number; perPage: number; password?: string },
  signal?: AbortSignal,
): Promise<Resp<{ content: (Pick<Obj, 'name' | 'size' | 'is_dir' | 'type'> & { parent: string })[] | null; total: number }>> =>
  post('/fs/search', { parent: o.parent, keywords: o.keywords, scope: 0, page: o.page, per_page: o.perPage, password: o.password ?? '' }, signal)

export const fsDecompress = (o: {
  srcDir: string
  dstDir: string
  names: string[]
  archivePass?: string
  innerPath?: string
  cacheFull?: boolean
  putIntoNewDir: boolean
  overwrite: boolean
}): Promise<Resp<unknown>> =>
  post('/fs/archive/decompress', {
    src_dir: o.srcDir,
    dst_dir: o.dstDir,
    name: o.names,
    archive_pass: o.archivePass ?? '',
    inner_path: o.innerPath ?? '/',
    cache_full: o.cacheFull ?? true,
    put_into_new_dir: o.putIntoNewDir,
    overwrite: o.overwrite,
  })

export const fsPutText = (path: string, text: string, o: { overwrite: boolean; password?: string }): Promise<Resp<unknown>> =>
  request('PUT', '/fs/put', {
    headers: {
      'File-Path': encodeURIComponent(path),
      Overwrite: String(o.overwrite),
      'Content-Type': 'text/plain; charset=utf-8',
      Password: o.password ?? '',
    },
    body: text,
  })

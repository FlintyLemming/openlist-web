import { request, type Resp } from './http'

export interface IndexProgress {
  obj_count: number
  is_done: boolean
  last_done_time: string | null
  error: string
}

export function indexProgress(signal?: AbortSignal): Promise<Resp<IndexProgress | null>> {
  return signal
    ? request<IndexProgress | null>('GET', '/admin/index/progress', { signal })
    : request<IndexProgress | null>('GET', '/admin/index/progress')
}

export function indexBuild(): Promise<Resp<null>> {
  return request<null>('POST', '/admin/index/build')
}

export function indexUpdate(paths: string[], maxDepth: number): Promise<Resp<null>> {
  return request<null>('POST', '/admin/index/update', { body: { paths, max_depth: maxDepth } })
}

export function indexStop(): Promise<Resp<null>> {
  return request<null>('POST', '/admin/index/stop')
}

export function indexClear(): Promise<Resp<null>> {
  return request<null>('POST', '/admin/index/clear')
}

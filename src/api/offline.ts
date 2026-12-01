import { request, type Resp } from './http'
import type { TaskInfo } from './task'

export type DeletePolicy =
  | 'delete_on_upload_succeed'
  | 'delete_on_upload_failed'
  | 'delete_never'
  | 'delete_always'
  | 'upload_download_stream'

export const DELETE_POLICIES: readonly DeletePolicy[] = [
  'delete_on_upload_succeed',
  'delete_on_upload_failed',
  'delete_never',
  'delete_always',
  'upload_download_stream',
]

export function offlineTools(absPath?: string, signal?: AbortSignal): Promise<Resp<string[] | null>> {
  const opts: { query?: Record<string, string>; signal?: AbortSignal } = {}
  if (absPath !== undefined) opts.query = { path: absPath }
  if (signal !== undefined) opts.signal = signal
  return request<string[] | null>('GET', '/public/offline_download_tools', opts)
}

export function addOfflineDownload(o: {
  path: string
  urls: string[]
  tool: string
  policy: DeletePolicy
}): Promise<Resp<{ tasks: TaskInfo[] } | null>> {
  return request<{ tasks: TaskInfo[] } | null>('POST', '/fs/add_offline_download', {
    body: {
      path: o.path,
      urls: o.urls,
      tool: o.tool,
      delete_policy: o.policy,
    },
  })
}

import { request, type Resp } from './http'

export type TaskType =
  | 'offline_download'
  | 'offline_download_transfer'
  | 'upload'
  | 'copy'
  | 'move'
  | 'decompress'
  | 'decompress_upload'

/** A background task's record from OpenList (tache v0.2.2). */
export interface TaskInfo {
  id: string
  name: string
  creator: string
  creator_role: number
  state: number
  status: string
  progress: number
  start_time: string | null
  end_time: string | null
  total_bytes: number
  error: string
}

/** One task of `type` ('decompress', 'copy', …); users see their own tasks, admins every task. */
export const taskInfo = (type: string, tid: string): Promise<Resp<TaskInfo>> =>
  request('POST', `/task/${type}/info`, { query: { tid } })

export const taskList = (
  type: TaskType,
  which: 'undone' | 'done',
  signal?: AbortSignal,
): Promise<Resp<TaskInfo[] | null>> => request('GET', `/task/${type}/${which}`, signal ? { signal } : {})

export const taskAct = (
  type: TaskType,
  op: 'cancel' | 'delete' | 'retry',
  tid: string,
): Promise<Resp<null>> => request('POST', `/task/${type}/${op}`, { query: { tid } })

export const taskActSome = (
  type: TaskType,
  op: 'cancel' | 'delete' | 'retry',
  tids: string[],
): Promise<Resp<Record<string, string> | null>> => request('POST', `/task/${type}/${op}_some`, { body: tids })

export const taskClear = (
  type: TaskType,
  op: 'clear_done' | 'clear_succeeded' | 'retry_failed',
): Promise<Resp<null>> => request('POST', `/task/${type}/${op}`, {})

import { request, type Resp } from './http'

/** A background task's state (OpenList's tache): 0 pending, 1 running, 2 succeeded, 4 canceled, 5 errored, 7 failed… */
export interface TaskInfo {
  state: number
}

/** One task of `type` ('decompress', 'copy', …); users see their own tasks, admins every task. */
export const taskInfo = (type: string, tid: string): Promise<Resp<TaskInfo>> => request('POST', `/task/${type}/info`, { query: { tid } })

import { request, type Resp } from './http'
import type { User } from './types'

export const userList = (): Promise<Resp<{ content: User[]; total: number } | null>> =>
  request('GET', '/admin/user/list')

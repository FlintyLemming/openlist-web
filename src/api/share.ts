import { request, type Resp } from './http'

export interface Share {
  id: string
  expires: string | null
  pwd: string
  accessed: number
  max_accessed: number
  disabled: boolean
  remark: string
  readme: string
  header: string
  order_by: string
  order_direction: string
  extract_folder: string
  files: string[]
  creator: string
  creator_role: number
}

export interface ShareCreate {
  files: string[]
  expires: string | null
  pwd: string
  max_accessed: number
  remark: string
  id?: string
}

export const shareCreate = (b: ShareCreate): Promise<Resp<Share>> => {
  const body: ShareCreate = b.id
    ? { files: b.files, expires: b.expires, pwd: b.pwd, max_accessed: b.max_accessed, remark: b.remark, id: b.id }
    : { files: b.files, expires: b.expires, pwd: b.pwd, max_accessed: b.max_accessed, remark: b.remark }
  return request<Share>('POST', '/share/create', { body })
}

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
  creator?: string
  disabled?: boolean
  readme?: string
  header?: string
  order_by?: string
  order_direction?: string
  extract_folder?: string
}

export interface ShareUpdate extends Omit<Share, 'creator_role'> {
  new_id?: string
}

const OPTIONAL_STR = ['id', 'creator', 'readme', 'header', 'order_by', 'order_direction', 'extract_folder'] as const

export const shareCreate = (b: ShareCreate): Promise<Resp<Share>> => {
  const body: ShareCreate = {
    files: b.files,
    expires: b.expires,
    pwd: b.pwd,
    max_accessed: b.max_accessed,
    remark: b.remark,
  }
  for (const k of OPTIONAL_STR) if (b[k]) body[k] = b[k]
  if (b.disabled === true) body.disabled = true
  return request<Share>('POST', '/share/create', { body })
}

export const shareList = (): Promise<Resp<{ content: Share[]; total: number } | null>> =>
  request('GET', '/share/list')

export const shareGet = (id: string): Promise<Resp<Share | null>> =>
  request('GET', '/share/get', { query: { id } })

export const shareUpdate = (b: ShareUpdate): Promise<Resp<Share | null>> => {
  const { new_id, ...rest } = b
  const body: ShareUpdate = new_id ? { ...rest, new_id } : rest
  return request<Share | null>('POST', '/share/update', { body })
}

export const shareEnable = (id: string): Promise<Resp<null>> =>
  request<null>('POST', '/share/enable', { query: { id } })

export const shareDisable = (id: string): Promise<Resp<null>> =>
  request<null>('POST', '/share/disable', { query: { id } })

export const shareDelete = (id: string): Promise<Resp<null>> =>
  request<null>('POST', '/share/delete', { query: { id } })

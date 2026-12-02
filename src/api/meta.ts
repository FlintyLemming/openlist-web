import { request, type Resp } from './http'

export interface Meta {
  id: number
  path: string
  read_users: number[]
  read_users_sub: boolean
  write_users: number[]
  write_users_sub: boolean
  password: string
  p_sub: boolean
  write: boolean
  w_sub: boolean
  hide: string
  h_sub: boolean
  readme: string
  r_sub: boolean
  header: string
  header_sub: boolean
}

type RawMeta = Omit<Meta, 'read_users' | 'write_users'> & {
  read_users?: number[] | null
  write_users?: number[] | null
}

export function normalizeMeta(m: RawMeta): Meta {
  return {
    ...m,
    read_users: Array.isArray(m.read_users) ? m.read_users : [],
    write_users: Array.isArray(m.write_users) ? m.write_users : [],
  }
}

export async function metaList(): Promise<Resp<{ content: Meta[]; total: number } | null>> {
  const r = await request<{ content: RawMeta[] | null; total: number } | null>('GET', '/admin/meta/list')
  if (r.code !== 200 || !r.data) return r as Resp<{ content: Meta[]; total: number } | null>
  return {
    ...r,
    data: {
      total: r.data.total,
      content: (r.data.content ?? []).map(normalizeMeta),
    },
  }
}

export async function metaGet(id: number): Promise<Resp<Meta | null>> {
  const r = await request<RawMeta | null>('GET', '/admin/meta/get', { query: { id } })
  if (r.code !== 200 || !r.data) return r as Resp<Meta | null>
  return { ...r, data: normalizeMeta(r.data) }
}

export const metaCreate = (m: Meta): Promise<Resp<null>> =>
  request('POST', '/admin/meta/create', { body: m })

export const metaUpdate = (m: Meta): Promise<Resp<null>> =>
  request('POST', '/admin/meta/update', { body: m })

export const metaDelete = (id: number): Promise<Resp<null>> =>
  request('POST', '/admin/meta/delete', { query: { id } })

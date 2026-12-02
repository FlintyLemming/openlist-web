import { request, type Resp } from './http'
import type { SshPublicKey } from './me'
import type { User } from './types'

export interface UserSave {
  id: number
  username: string
  password: string
  base_path: string
  role: number
  permission: number
  disabled: boolean
  sso_id: string
  allow_ldap: boolean
}

export const userList = (): Promise<Resp<{ content: User[]; total: number } | null>> =>
  request('GET', '/admin/user/list')

export const userGet = (id: number): Promise<Resp<User | null>> =>
  request('GET', '/admin/user/get', { query: { id } })

export const userCreate = (u: UserSave): Promise<Resp<null>> =>
  request('POST', '/admin/user/create', { body: u })

export const userUpdate = (u: UserSave): Promise<Resp<null>> =>
  request('POST', '/admin/user/update', { body: u })

export const userDelete = (id: number): Promise<Resp<null>> =>
  request('POST', '/admin/user/delete', { query: { id } })

export const userCancel2fa = (id: number): Promise<Resp<null>> =>
  request('POST', '/admin/user/cancel_2fa', { query: { id } })

export const userDelCache = (username: string): Promise<Resp<null>> =>
  request('POST', '/admin/user/del_cache', { query: { username } })

export const userSshKeyList = (uid: number): Promise<Resp<{ content: SshPublicKey[]; total: number } | null>> =>
  request('GET', '/admin/user/sshkey/list', { query: { uid } })

export const userSshKeyDelete = (id: number): Promise<Resp<null>> =>
  request('POST', '/admin/user/sshkey/delete', { query: { id } })

import { request, type Resp } from './http'

export interface Storage {
  id: number
  mount_path: string
  order: number
  driver: string
  cache_expiration: number
  custom_cache_policies: string
  status: string
  addition: string
  remark: string
  modified: string
  disabled: boolean
  disable_index: boolean
  enable_sign: boolean
  seed_policy: 'inherit' | 'on' | 'off'
  order_by: '' | 'name' | 'size' | 'modified'
  order_direction: '' | 'asc' | 'desc'
  extract_folder: '' | 'front' | 'back'
  web_proxy: boolean
  webdav_policy: '302_redirect' | 'use_proxy_url' | 'native_proxy'
  proxy_range: boolean
  down_proxy_url: string
  disable_proxy_sign: boolean
  mount_details?: { total_space: number; used_space: number; free_space: number }
}

export interface DriverItem {
  name: string
  type: string
  default: string
  options: string
  required: boolean
  help: string
}

export interface DriverConfig {
  name: string
  local_sort: boolean
  only_proxy: boolean
  no_cache: boolean
  no_upload: boolean
  need_ms: boolean
  default_root: string
  alert: string
  only_indices: boolean
  prefer_proxy: boolean
}

export interface DriverInfo {
  common: DriverItem[]
  additional: DriverItem[]
  config: DriverConfig
}

export function storageList(): Promise<Resp<{ content: Storage[]; total: number } | null>> {
  return request<{ content: Storage[]; total: number } | null>('GET', '/admin/storage/list')
}

export function storageGet(id: number): Promise<Resp<Storage | null>> {
  return request<Storage | null>('GET', '/admin/storage/get', { query: { id } })
}

export function storageCreate(s: Storage): Promise<Resp<{ id: number } | null>> {
  // The server stamps its own modified time and rejects "" (Go time.Time binding), so never send one.
  const body: Partial<Storage> = { ...s }
  delete body.modified
  return request<{ id: number } | null>('POST', '/admin/storage/create', { body })
}

export function storageUpdate(s: Storage): Promise<Resp<null>> {
  return request<null>('POST', '/admin/storage/update', { body: s })
}

export function storageEnable(id: number): Promise<Resp<null>> {
  return request<null>('POST', '/admin/storage/enable', { query: { id } })
}

export function storageDisable(id: number): Promise<Resp<null>> {
  return request<null>('POST', '/admin/storage/disable', { query: { id } })
}

export function storageDelete(id: number): Promise<Resp<null>> {
  return request<null>('POST', '/admin/storage/delete', { query: { id } })
}

export function storageLoadAll(): Promise<Resp<null>> {
  return request<null>('POST', '/admin/storage/load_all')
}

export function driverNames(): Promise<Resp<string[] | null>> {
  return request<string[] | null>('GET', '/admin/driver/names')
}

export function driverInfo(driver: string): Promise<Resp<DriverInfo | null>> {
  return request<DriverInfo | null>('GET', '/admin/driver/info', { query: { driver } })
}

import { request, type Resp } from './http'

export interface SettingItem {
  key: string
  value: string
  help: string
  type: string
  options: string
  group: number
  flag: number
  index: number
}

export function settingList(group?: number): Promise<Resp<SettingItem[] | null>> {
  return group === undefined
    ? request<SettingItem[] | null>('GET', '/admin/setting/list')
    : request<SettingItem[] | null>('GET', '/admin/setting/list', { query: { group } })
}

export function settingGet(key: string): Promise<Resp<SettingItem | null>> {
  return request<SettingItem | null>('GET', '/admin/setting/get', { query: { key } })
}

export function settingSave(items: SettingItem[]): Promise<Resp<null>> {
  return request<null>('POST', '/admin/setting/save', { body: items })
}

export function settingDelete(key: string): Promise<Resp<null>> {
  return request<null>('POST', '/admin/setting/delete', { query: { key } })
}

export function settingDefault(group: number): Promise<Resp<SettingItem[] | null>> {
  return request<SettingItem[] | null>('POST', '/admin/setting/default', { query: { group } })
}

export function settingResetToken(): Promise<Resp<string | null>> {
  return request<string | null>('POST', '/admin/setting/reset_token')
}

export function setTool(endpoint: string, body: Record<string, string>): Promise<Resp<string | null>> {
  return request<string | null>('POST', `/admin/setting/${endpoint}`, { body })
}

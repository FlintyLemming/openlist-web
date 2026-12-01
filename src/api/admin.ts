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

export function settingList(group: number): Promise<Resp<SettingItem[] | null>> {
  return request<SettingItem[] | null>('GET', '/admin/setting/list', { query: { group } })
}

export function setTool(endpoint: string, body: Record<string, string>): Promise<Resp<string | null>> {
  return request<string | null>('POST', `/admin/setting/${endpoint}`, { body })
}

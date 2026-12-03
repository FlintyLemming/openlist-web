export interface Obj {
  name: string
  size: number
  is_dir: boolean
  modified: string
  created: string
  sign: string
  thumb: string
  type: number
  hash_info?: Record<string, string> | null
  mount_details?: { total_space?: number; free_space?: number; used_space?: number; driver_name: string }
}

export interface User {
  id: number
  username: string
  base_path: string
  role: number
  permission: number
  disabled: boolean
  otp?: boolean
  sso_id?: string
  allow_ldap?: boolean
}

export interface FsListData {
  content: Obj[] | null
  total: number
  readme: string
  header: string
  write: boolean
  provider: string
}

export interface VideoTranscode {
  template_id: string
  url: string
}

export interface VideoPreviewData {
  video_preview_play_info: {
    live_transcoding_task_list: VideoTranscode[]
  }
}

export type FsGetData = Obj & {
  raw_url: string
  readme: string
  header: string
  provider: string
  related: Obj[] | null
}

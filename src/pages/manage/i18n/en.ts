import type { zhManage } from './zh-CN'
import { enManageAdmin } from './en.admin'
import { enManageCore } from './en.core'

export const enManage: Record<keyof typeof zhManage, string> = {
  ...enManageCore,
  ...enManageAdmin,
}

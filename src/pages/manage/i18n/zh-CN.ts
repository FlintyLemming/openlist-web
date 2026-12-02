import { zhManageAdmin } from './zh-CN.admin'
import { zhManageCore } from './zh-CN.core'

export const zhManage = {
  ...zhManageCore,
  ...zhManageAdmin,
} as const

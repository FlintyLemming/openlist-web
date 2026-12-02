import { createLazyDict, type Locale } from '~/i18n'
import type { zhManage } from './zh-CN'

export type ManageKey = keyof typeof zhManage

const dict = createLazyDict<ManageKey>({
  'zh-CN': () => import('./zh-CN').then((m) => m.zhManage),
  en: () => import('./en').then((m) => m.enManage),
})

export function tm(key: ManageKey, params?: Record<string, string | number>): string {
  return dict.t(key, params)
}

export function ensureManageDict(l?: Locale): Promise<void> {
  return dict.ensure(l)
}

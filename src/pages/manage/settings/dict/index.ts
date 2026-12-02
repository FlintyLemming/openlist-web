import { createLazyDict, type Locale } from '~/i18n'
import { tm } from '../../i18n'
import type { zhSettingHelps, zhSettingOpts, zhSettings } from './zh-CN'

export type SettingKey = keyof typeof zhSettings
type SettingOptKey = keyof typeof zhSettingOpts
type SettingHelpKey = keyof typeof zhSettingHelps

const labelDict = createLazyDict<SettingKey>({
  'zh-CN': () => import('./zh-CN').then((m) => m.zhSettings),
  en: () => import('./en').then((m) => m.enSettings),
})

const optDict = createLazyDict<SettingOptKey>({
  'zh-CN': () => import('./zh-CN').then((m) => m.zhSettingOpts),
  en: () => import('./en').then((m) => m.enSettingOpts),
})

const helpDict = createLazyDict<SettingHelpKey>({
  'zh-CN': () => import('./zh-CN').then((m) => m.zhSettingHelps),
  en: () => import('./en').then((m) => m.enSettingHelps),
})

const UNUSED_BY_FRONTEND = new Set([
  'main_color',
  'home_container',
  'settings_layout',
  'share_summary_content',
])

export async function ensureSettingDict(l?: Locale): Promise<void> {
  await Promise.all([labelDict.ensure(l), optDict.ensure(l), helpDict.ensure(l)])
}

export function settingLabel(key: string): string {
  return labelDict.has(key) ? labelDict.t(key) : key
}

export function settingOptionLabel(key: string, opt: string): string {
  const k = `${key}.${opt}`
  return optDict.has(k) ? optDict.t(k) : opt
}

export function settingHelp(key: string, fallback?: string): string {
  return helpDict.has(key) ? helpDict.t(key) : (fallback ?? '')
}

export function settingExtraNote(key: string): string {
  return UNUSED_BY_FRONTEND.has(key) ? tm('settings.unused_note') : ''
}

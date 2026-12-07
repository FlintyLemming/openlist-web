import { createLazyDict, type Locale } from '~/i18n'
import type { zhArchive } from './zh-CN'

export type ArchiveKey = keyof typeof zhArchive

const dict = createLazyDict<ArchiveKey>({
  'zh-CN': () => import('./zh-CN').then((m) => m.zhArchive),
  en: () => import('./en').then((m) => m.enArchive),
})

export function ta(key: ArchiveKey, params?: Record<string, string | number>): string {
  return dict.t(key, params)
}

export function ensureArchiveDict(l?: Locale): Promise<void> {
  return dict.ensure(l)
}

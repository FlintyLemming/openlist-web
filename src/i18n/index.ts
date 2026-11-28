import { createSignal } from 'solid-js'
import { zh } from './zh-CN'
import { readJSON, writeJSON } from '~/lib/storage'

export type Locale = 'zh-CN' | 'en'
export type DictKey = keyof typeof zh

const KEY = 'olw.locale'

export function detectLocale(navLang: string, saved: string | null): Locale {
  if (saved === 'zh-CN' || saved === 'en') return saved
  return navLang.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en'
}

const initial = detectLocale(
  typeof navigator === 'undefined' ? 'en' : navigator.language,
  readJSON<string | null>(KEY, null),
)
const [locale, setLocaleSignal] = createSignal<Locale>(initial)
const [dict, setDict] = createSignal<Record<string, string>>(zh)
export { locale }

async function load(l: Locale): Promise<Record<string, string>> {
  return l === 'zh-CN' ? zh : (await import('./en')).en
}

export async function setLocale(l: Locale): Promise<void> {
  const d = await load(l)
  setDict(d)
  setLocaleSignal(l)
  writeJSON(KEY, l)
  if (typeof document !== 'undefined') document.documentElement.lang = l
}

export function t(key: DictKey, params?: Record<string, string | number>): string {
  const s = dict()[key]
  if (s === undefined) return key
  return params ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m)) : s
}

/** Load the detected locale's dictionary before first render. */
export function initI18n(): Promise<void> {
  return setLocale(initial)
}

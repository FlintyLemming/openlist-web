import { createSignal } from 'solid-js'
import { readJSON, writeJSON } from '~/lib/storage'

export type ThemeMode = 'system' | 'light' | 'dark'
const KEY = 'olw.theme'

export function resolveTheme(mode: ThemeMode, prefersDark: boolean): 'light' | 'dark' {
  return mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode
}

const prefersDark = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches

function apply(mode: ThemeMode): void {
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = resolveTheme(mode, prefersDark())
}

const saved = readJSON<string>(KEY, 'system')
const [themeMode, setMode] = createSignal<ThemeMode>(saved === 'light' || saved === 'dark' ? saved : 'system')
export { themeMode }

export function setThemeMode(m: ThemeMode): void {
  setMode(m)
  writeJSON(KEY, m)
  apply(m)
}

/** Apply the saved mode and follow OS changes while in 'system' mode. */
export function initTheme(): void {
  apply(themeMode())
  if (typeof matchMedia !== 'undefined') {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (themeMode() === 'system') apply('system')
    })
  }
}

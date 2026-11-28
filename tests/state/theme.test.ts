import { describe, expect, it } from 'vitest'
import { resolveTheme, setThemeMode, themeMode } from '~/state/theme'

describe('theme', () => {
  it('resolves', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
  it('sets attribute and persists', () => {
    setThemeMode('dark')
    expect(themeMode()).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem('olw.theme')).toBe('"dark"')
  })
})
